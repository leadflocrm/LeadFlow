// One-time: convert legacy Workflows into PAUSED Sequences (idempotent).
// Usage (from backend/): node scripts/migrate-workflows.js [--dry-run]
import 'dotenv/config';
import supabase from '../config/supabaseClient.js';
import { convertWorkflow } from '../services/workflowMigration.js';
import { validateSteps } from '../services/sequences.js';

const dry = process.argv.includes('--dry-run');
const { data: wfs, error } = await supabase.from('workflows').select('*').is('migrated_to', null);
if (error) { console.error(error.message); process.exit(1); }

let made = 0;
for (const wf of wfs || []) {
  const { sequence, skipped, empty } = convertWorkflow(wf);
  const problem = empty ? 'no convertible steps' : validateSteps(sequence.steps);
  console.log(`${wf.account_id}  "${wf.name}" → ${empty ? 'skipped' : `${sequence.steps.length} steps`}${skipped.length ? `  (not converted: ${skipped.join('; ')})` : ''}${problem && !empty ? `  INVALID: ${problem}` : ''}`);
  if (dry || empty || problem) continue;
  const { data: seq, error: e } = await supabase.from('sequences').insert([{ ...sequence, account_id: wf.account_id }]).select('id').single();
  if (e) { console.error('  insert failed:', e.message); continue; }
  await supabase.from('workflows').update({ is_active: false, migrated_to: seq.id }).eq('id', wf.id);
  made++;
}
console.log(dry ? 'Dry run — nothing written.' : `Created ${made} paused sequence(s). Managers should review and turn them on.`);
process.exit(0);
