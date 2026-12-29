'use strict';

const STORAGE_KEY = 'hisaab:v1';
const MAX_PAISE = 100000000000; // ₹100 crore per expense
const EXACT_LIMIT = 20; // most unsettled people for the exact settlement search

/* ---------- Money and calculations (pure functions, integer paise) ---------- */

/** Parses "1200" or "99.50" into paise; returns null if invalid. */
function toPaise(text) {
  const value = String(text).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return null;
  const paise = Math.round(Number(value) * 100);
  return paise > 0 && paise <= MAX_PAISE ? paise : null;
}

const formatMoney = (paise) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100);

/** Equal split. Leftover paise go one each to the first participants, so shares add up exactly. */
function splitShares(amount, participants) {
  const base = Math.floor(amount / participants.length);
  const extra = amount % participants.length;
  return participants.map((id, i) => [id, base + (i < extra ? 1 : 0)]);
}

/** Returns one { id, name, paid, share, net } per member. Positive net means "gets back". */
function calculateBalances(group) {
  const rows = new Map(group.members.map((m) => [m.id, { ...m, paid: 0, share: 0, net: 0 }]));
  for (const expense of group.expenses) {
    rows.get(expense.payer).paid += expense.amount;
    for (const [id, share] of splitShares(expense.amount, expense.participants)) rows.get(id).share += share;
  }
  for (const row of rows.values()) row.net = row.paid - row.share;
  return [...rows.values()];
}

/**
 * Splits people into the maximum number of subgroups that each sum to zero.
 * A subgroup of k people needs k - 1 payments, so more subgroups means fewer payments.
 * Bitmask dynamic programming, O(n * 2^n).
 */
function zeroSumGroups(people) {
  const n = people.length;
  if (n === 0 || n > EXACT_LIMIT) return n ? [people] : []; // very large groups: greedy only
  const size = 1 << n;
  const sum = new Float64Array(size); // exact for integers of this size
  const best = new Uint8Array(size);
  const removed = new Uint8Array(size);
  for (let mask = 1; mask < size; mask++) {
    const low = mask & -mask;
    sum[mask] = sum[mask ^ low] + people[31 - Math.clz32(low)].net;
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i) && best[mask ^ (1 << i)] >= best[mask]) {
        best[mask] = best[mask ^ (1 << i)];
        removed[mask] = i;
      }
    }
    if (sum[mask] === 0) best[mask]++;
  }
  // Walk back through the choices, closing a subgroup each time the rest sums to zero.
  const groups = [];
  for (let mask = size - 1; mask; mask ^= 1 << removed[mask]) {
    if (sum[mask] === 0) groups.push([]);
    groups[groups.length - 1].push(people[removed[mask]]);
  }
  return groups;
}

/** Returns the fewest payments [{ from, to, amount }] that bring every net balance to zero. */
function settleDebts(balances) {
  const payments = [];
  for (const group of zeroSumGroups(balances.filter((b) => b.net !== 0))) {
    const debtors = group.filter((p) => p.net < 0).map((p) => ({ id: p.id, due: -p.net }));
    const creditors = group.filter((p) => p.net > 0).map((p) => ({ id: p.id, due: p.net }));
    let d = 0;
    let c = 0;
    while (d < debtors.length && c < creditors.length) {
      const amount = Math.min(debtors[d].due, creditors[c].due);
      payments.push({ from: debtors[d].id, to: creditors[c].id, amount });
      debtors[d].due -= amount;
      creditors[c].due -= amount;
      if (debtors[d].due === 0) d++;
      if (creditors[c].due === 0) c++;
    }
  }
  return payments;
}

/* ---------- Data model and storage ---------- */

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const emptyState = () => ({ groups: [], activeId: null });
const isText = (v) => typeof v === 'string' && v.trim() !== '';

function isValidGroup(g) {
  if (!g || !isText(g.id) || !isText(g.name) || !Array.isArray(g.members) || !Array.isArray(g.expenses)) return false;
  if (!g.members.every((m) => m && isText(m.id) && isText(m.name))) return false;
  const ids = new Set(g.members.map((m) => m.id));
  return g.expenses.every((e) =>
    e && isText(e.id) && isText(e.description) && Number.isSafeInteger(e.amount) && e.amount > 0 &&
    e.amount <= MAX_PAISE && ids.has(e.payer) && Array.isArray(e.participants) && e.participants.length > 0 &&
    new Set(e.participants).size === e.participants.length && e.participants.every((id) => ids.has(id)));
}

/** Turns stored text into a safe state. `damaged` is true if anything had to be discarded. */
function parseState(raw) {
  if (raw === null) return { state: emptyState(), damaged: false };
  try {
    const data = JSON.parse(raw);
    const groups = data.groups.filter(isValidGroup);
    const activeId = groups.some((g) => g.id === data.activeId) ? data.activeId : groups[0]?.id ?? null;
    return { state: { groups, activeId }, damaged: groups.length !== data.groups.length };
  } catch {
    return { state: emptyState(), damaged: true };
  }
}

function sampleGroup() {
  const members = ['Alice', 'Bob', 'Charlie', 'Dev'].map((name) => ({ id: newId(), name }));
  const [a, b, c, d] = members.map((m) => m.id);
  const expense = (description, amount, payer, participants) => ({ id: newId(), description, amount, payer, participants });
  return {
    id: newId(), name: 'Goa trip', members,
    expenses: [
      expense('Dinner', 120000, a, [a, b, c]),
      expense('Cab', 60000, b, [b, d]),
      expense('Snacks', 10000, c, [a, b, c]),
    ],
  };
}

/* ---------- User interface ---------- */

function initApp() {
  const $ = (id) => document.getElementById(id);
  const escapeHtml = (text) => text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
  let state = emptyState();
  let editingId = null;
  let toastTimer;

  function notify(message, isError = false) {
    $('toast').textContent = message;
    $('toast').className = isError ? 'error' : '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 4000);
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const result = parseState(raw);
      state = result.state;
      if (result.damaged) {
        localStorage.setItem(`${STORAGE_KEY}:backup`, raw);
        notify('Some saved data was damaged and was skipped. A backup copy was kept.', true);
      }
    } catch {
      notify('Browser storage is unavailable. Changes may be lost on reload.', true);
    }
  }

  /** Saves, redraws, and reports the outcome. */
  function commit(message) {
    let saved = true;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { saved = false; }
    render();
    notify(saved ? message : 'Could not save. This change will be lost on reload.', !saved);
  }

  const activeGroup = () => state.groups.find((g) => g.id === state.activeId);

  function resetExpenseForm() {
    editingId = null;
    $('expense-form').reset();
    $('form-title').textContent = 'Add expense';
    $('save-btn').textContent = 'Add expense';
    $('cancel-btn').hidden = true;
    renderChoices();
  }

  /** Fills the payer list and participant checkboxes. No arguments means everyone is ticked. */
  function renderChoices(payer = '', selected = null) {
    const members = activeGroup()?.members ?? [];
    $('payer').innerHTML = members
      .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)}</option>`).join('');
    if (payer) $('payer').value = payer;
    $('participants').innerHTML = members.map((m) =>
      `<label><input type="checkbox" value="${escapeHtml(m.id)}" ${!selected || selected.includes(m.id) ? 'checked' : ''}> ${escapeHtml(m.name)}</label>`
    ).join('') || '<span class="muted">Add members first.</span>';
    $('save-btn').disabled = members.length === 0;
  }

  function render() {
    const group = activeGroup();
    $('welcome').hidden = Boolean(group);
    $('dashboard').hidden = !group;
    $('group-select').hidden = !group;
    $('group-select').innerHTML = state.groups
      .map((g) => `<option value="${escapeHtml(g.id)}">${escapeHtml(g.name)}</option>`).join('');
    if (!group) return;
    $('group-select').value = group.id;

    const balances = calculateBalances(group);
    const payments = settleDebts(balances);
    const name = (id) => escapeHtml(group.members.find((m) => m.id === id).name);
    const total = group.expenses.reduce((sum, e) => sum + e.amount, 0);

    $('summary').innerHTML = [
      ['Total spent', formatMoney(total)], ['Members', group.members.length],
      ['Expenses', group.expenses.length], ['Payments to settle', payments.length],
    ].map(([label, value]) => `<div class="card"><span class="muted">${label}</span><strong>${value}</strong></div>`).join('');

    $('members').innerHTML = group.members.map((m) =>
      `<li>${escapeHtml(m.name)} <button type="button" class="link" data-remove="${escapeHtml(m.id)}" aria-label="Remove ${escapeHtml(m.name)}">✕</button></li>`
    ).join('') || '<li>No members yet</li>';

    $('settlements').innerHTML = payments.map((p) =>
      `<li><span><b>${name(p.from)}</b> pays <b>${name(p.to)}</b></span><b>${formatMoney(p.amount)}</b></li>`
    ).join('') || `<li class="muted">${group.expenses.length ? 'All settled. Nobody owes anything.' : 'Add an expense to see who pays whom.'}</li>`;

    $('balances').innerHTML = balances.length ? `<table>
      <thead><tr><th>Member</th><th>Paid</th><th>Share</th><th>Net</th></tr></thead><tbody>` +
      balances.map((b) => {
        const tone = b.net > 0 ? 'credit' : b.net < 0 ? 'debit' : 'muted';
        const label = b.net > 0 ? 'gets ' : b.net < 0 ? 'owes ' : 'settled ';
        return `<tr><td>${escapeHtml(b.name)}</td><td>${formatMoney(b.paid)}</td><td>${formatMoney(b.share)}</td>
          <td class="${tone}">${label}${formatMoney(Math.abs(b.net))}</td></tr>`;
      }).join('') + '</tbody></table>' : '<p class="muted">Add members to see balances.</p>';

    $('history').innerHTML = [...group.expenses].reverse().map((e) => `<li>
      <div><b>${escapeHtml(e.description)}</b><br><small>${name(e.payer)} paid for ${e.participants.map(name).join(', ')}</small></div>
      <div><b>${formatMoney(e.amount)}</b><br>
        <button type="button" class="link" data-edit="${escapeHtml(e.id)}">Edit</button>
        <button type="button" class="link danger" data-delete="${escapeHtml(e.id)}">Delete</button></div></li>`
    ).join('') || '<li class="muted">No expenses yet. Add your first one using the form.</li>';
  }

  function showGroup(message) {
    render();
    resetExpenseForm();
    commit(message);
  }

  $('group-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const name = $('group-name').value.trim();
    if (!name) return notify('Enter a group name.', true);
    const group = { id: newId(), name, members: [], expenses: [] };
    state.groups.push(group);
    state.activeId = group.id;
    event.target.reset();
    showGroup('Group created. Now add its members.');
  });

  $('sample-btn').addEventListener('click', () => {
    const group = sampleGroup();
    state.groups.push(group);
    state.activeId = group.id;
    showGroup('Sample data loaded.');
  });

  $('group-select').addEventListener('change', (event) => {
    state.activeId = event.target.value;
    showGroup('Group switched.');
  });

  $('delete-group').addEventListener('click', () => {
    if (!confirm(`Delete "${activeGroup().name}" and all its expenses?`)) return;
    state.groups = state.groups.filter((g) => g.id !== state.activeId);
    state.activeId = state.groups[0]?.id ?? null;
    showGroup('Group deleted.');
  });

  $('member-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const group = activeGroup();
    const name = $('member-name').value.trim();
    if (!name) return notify('Enter a name.', true);
    if (group.members.some((m) => m.name.toLowerCase() === name.toLowerCase())) {
      return notify(`${name} is already in this group.`, true);
    }
    const member = { id: newId(), name };
    // Keep the current ticks and payer, and tick the newcomer.
    const ticked = [...document.querySelectorAll('#participants input:checked')].map((i) => i.value);
    const payer = $('payer').value;
    group.members.push(member);
    renderChoices(payer, [...ticked, member.id]);
    event.target.reset();
    commit(`${name} added.`);
  });

  $('members').addEventListener('click', (event) => {
    const id = event.target.dataset.remove;
    if (!id) return;
    const group = activeGroup();
    if (group.expenses.some((e) => e.payer === id || e.participants.includes(id))) {
      return notify('This member is part of an expense. Edit or delete those expenses first.', true);
    }
    group.members = group.members.filter((m) => m.id !== id);
    if (editingId) resetExpenseForm(); else renderChoices();
    commit('Member removed.');
  });

  $('expense-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const description = $('description').value.trim();
    const amount = toPaise($('amount').value);
    const participants = [...document.querySelectorAll('#participants input:checked')].map((i) => i.value);
    if (!description) return notify('Enter a description.', true);
    if (amount === null) return notify('Enter an amount above 0, up to ₹100 crore, with at most 2 decimals.', true);
    if (!participants.length) return notify('Select at least one participant.', true);

    const group = activeGroup();
    const expense = { id: editingId ?? newId(), description, amount, payer: $('payer').value, participants };
    const index = group.expenses.findIndex((e) => e.id === editingId);
    if (index >= 0) group.expenses[index] = expense; else group.expenses.push(expense);
    resetExpenseForm();
    commit(index >= 0 ? 'Expense updated.' : 'Expense added.');
  });

  $('cancel-btn').addEventListener('click', resetExpenseForm);

  $('history').addEventListener('click', (event) => {
    const { edit, delete: remove } = event.target.dataset;
    const group = activeGroup();
    if (edit) {
      const expense = group.expenses.find((e) => e.id === edit);
      editingId = edit;
      $('description').value = expense.description;
      $('amount').value = (expense.amount / 100).toFixed(2);
      renderChoices(expense.payer, expense.participants);
      $('form-title').textContent = 'Edit expense';
      $('save-btn').textContent = 'Save changes';
      $('cancel-btn').hidden = false;
      $('expense-form').scrollIntoView({ block: 'center' });
      $('description').focus();
    } else if (remove && confirm('Delete this expense?')) {
      group.expenses = group.expenses.filter((e) => e.id !== remove);
      if (editingId === remove) resetExpenseForm();
      commit('Expense deleted.');
    }
  });

  // Reload when another tab saves, so this tab doesn't overwrite newer data.
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return;
    load();
    render();
    resetExpenseForm();
  });

  load();
  render();
  resetExpenseForm();
}

if (typeof document !== 'undefined') initApp();
if (typeof module !== 'undefined') {
  module.exports = { toPaise, splitShares, calculateBalances, settleDebts, parseState, sampleGroup };
}
