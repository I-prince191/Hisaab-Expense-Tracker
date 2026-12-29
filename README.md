Architecture

script.js has three layers: pure calculations, validated localStorage access, and a UI that redraws from a single state object.
Money is stored as integer paise, so balances always sum to exactly zero.
Balances are calculated from the expenses each time and never stored, so edits and deletes can't leave stale figures.
Settlement splits balances into the most zero-sum subgroups possible. This gives the true minimum number of payments, which the usual "largest debtor pays largest creditor" method doesn't guarantee.
