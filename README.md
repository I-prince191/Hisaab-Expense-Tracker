Hisaab 🧾

Split expenses with your squad. Add people to a group, log who paid what, and Hisaab works out who owes whom, using the fewest payments possible.

Built with React 18, Tailwind CSS v4 and Vite. No backend: everything is saved in your browser.

Features
Multiple groups: one for the trip, one for the flat, and so on.
People: add and remove members of a group.
Expenses: log a description, amount (₹), who paid, and who shared it (equal split).
Edit and delete: delete uses a two-tap confirm that resets after 3 seconds.
Settle up: shows the minimum set of payments, with a "Record payment" button that logs the payment so balances update.
Persistent: data survives a refresh via localStorage (key: hisaab.v1).
3D UI: spinning coin, pointer-tilt cards with glare, pressable buttons, perspective floor. Motion is turned off if the user prefers reduced motion.
Getting started

Requires Node.js 18 or newer.

bash
npm install
npm run dev       # start the dev server
npm run build     # production build in dist/
npm run preview   # preview the production build
Project structure
hisaab/
├── index.html
├── package.json
├── vite.config.js        # React + Tailwind plugins
└── src/
    ├── main.jsx          # entry point
    ├── App.jsx           # UI and state (groups, people, expenses)
    ├── settle.js         # balance + settle-up algorithm (plain JS)
    └── index.css         # Tailwind import + 3D effects (coin, tilt, buttons)
How the settle-up works

All money is stored as integer paise (₹1 = 100) to avoid floating-point errors.

Balances (balances()): for each expense, the payer is credited the full amount, and each person who shared it is debited their share. If the amount doesn't divide evenly, the leftover paise go one each to the first few people, so totals always add up. A positive balance means "gets back", a negative one means "owes".
Settle up (settleUp()): split people into creditors and debtors. Repeatedly match the biggest debtor with the biggest creditor and have the debtor pay min(debt, credit). Each payment clears at least one person to zero, so a group of n people needs at most n − 1 payments.

This greedy approach is fast and gives a very good result, but it is not guaranteed to be the absolute minimum in every case. Finding the true minimum means splitting the balances into the largest possible zero-sum subgroups, which is much more expensive for big groups.

Data format

Stored in localStorage under hisaab.v1:

json
{
  "active": "groupId",
  "groups": [{
    "id": "…", "name": "Goa trip",
    "people": [{ "id": "…", "name": "Asha" }],
    "expenses": [{
      "id": "…", "desc": "Dinner", "amount": 120000,
      "payer": "personId", "split": ["personId", "…"],
      "date": "12 Dec", "settle": false
    }]
  }]
}

settle: true marks a recorded payment between two people.

Notes and ideas
A person who appears in any expense can't be removed until those expenses are edited or deleted, which keeps balances correct.
Tailwind v4 is configured through the Vite plugin, so there is no tailwind.config.js. For Tailwind v3, add a config file and replace @import "tailwindcss" in index.css with the three @tailwind directives.
Ideas to extend: unequal splits (by amount or percent), export/import as JSON, currency choice, a light theme.
