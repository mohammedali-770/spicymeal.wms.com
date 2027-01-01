'use strict';
// Who bears the cost of a short delivery (Ahmed's rule questions of 28 Dec 2026, SC-11, built with the recommended answer):
// a loading mistake or the driver costs the warehouse or factory that sent the goods. Every other reason, and a short
// item without a reason yet, stays a cost of the branch. Used by the books (ledger.js) and the reports (shortages.js).
const DEPT_REASONS = ['LOADING', 'DRIVER'];
module.exports = { DEPT_REASONS };
