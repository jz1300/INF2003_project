// POST /api/triage: assign the nurse (patientnurses) and save a triage note in MongoDB.
// The handler lives in notes.js with the rest of the clinical-notes code.
import { Router } from 'express';
import { postTriage } from './notes.js';

export const router = Router();

router.post('/', postTriage);
