# Hisaab – Group Expense Splitter

Track shared expenses and see who pays whom. Plain HTML, CSS and JavaScript; data stays in your browser's localStorage.

**Features:** multiple groups, member management, add/edit/delete expenses, equal splits, per-member balances, minimum-payment settlement.

## Run locally

Open `index.html` in a browser, or (recommended) serve the folder:

```bash
cd hisaab
python -m http.server 8000   # then open http://localhost:8000
```

The web font needs internet access; without it a system font is used.

## Publish on GitHub Pages

1. Create a public repository on GitHub, for example `hisaab`.
2. From inside the `hisaab` folder:

```bash
git init
git add .
git commit -m "Add Hisaab"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/hisaab.git
git push -u origin main
```

3. In the repository, open **Settings → Pages**. Choose **Deploy from a branch**, then `main` and `/ (root)`, and save.
4. After a minute or two the site is at `https://YOUR-USERNAME.github.io/hisaab/`.

## How it works

- Money is stored as integer paise. If a split is uneven, the leftover paise go one each to the first selected participants.
- `net = paid - share`. Positive means the person gets money back.
- Settlement finds the largest number of zero-sum subgroups, then settles each with (size − 1) payments. This is the minimum. The exact search covers up to 20 unsettled people; above that a simple greedy method is used, which may not be minimal.
- A member who appears in any expense cannot be removed.
- Damaged saved data is skipped, with a copy kept under `hisaab:v1:backup`.

## Sample test data

Click **Load sample data** (shown when there are no groups). Members: Alice, Bob, Charlie, Dev.

| Expense | Amount | Paid by | Split between |
|---|---|---|---|
| Dinner | ₹1,200 | Alice | Alice, Bob, Charlie |
| Cab | ₹600 | Bob | Bob, Dev |
| Snacks | ₹100 | Charlie | Alice, Bob, Charlie |

Expected net: Alice +₹766.66, Bob −₹133.33, Charlie −₹333.33, Dev −₹300.00. Bob, Charlie and Dev each pay Alice.

## Manual test guide

Use a new group for each of scenarios 1–3, 7 and 8. A, B, C… are members.

| # | Scenario | Steps | Expected |
|---|---|---|---|
| 1 | One payer | A pays 1200 for A, B, C | B and C each pay A ₹400 |
| 2 | Different payers | A pays 900 and B pays 300, both for A, B, C | A +500, B −100, C −400 |
| 3 | Non-participant | A pays 500 for A, B (C unticked) | B pays A ₹250; C settled |
| 4 | Edit | In scenario 3, change 500 to 700 | B pays A ₹350 |
| 5 | Delete | Delete that expense and confirm | All balances zero |
| 6 | Persistence | Load sample data, refresh | Same members, expenses and balances |
| 7 | All zero | A pays 100 for B; B pays 100 for A | "All settled" |
| 8 | Many debtors and creditors | Members A–E. A pays 3 for C only; A pays 3 for D only; B pays 4 for E only | C and D each pay A ₹3, E pays B ₹4: exactly 3 payments (a largest-first greedy method needs 4) |

Also try: removing a member who has an expense (blocked), an amount such as `0` or `1.234` (rejected), and putting `{broken` into the `hisaab:v1` key in DevTools before refreshing (warning, app still works).
