import { EventEmitter } from 'node:events';

// Observer: modules publish what happened here; subscribers (like the activity log) react
// without the publishing module knowing they exist.
export const events = new EventEmitter();
