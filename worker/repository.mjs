// All write-side changes are transactional inside the SQL command trigger.
export async function writeLedger(db,h,id,expected,state,userId){
 try{
  const r=await db.prepare('INSERT INTO planner_write_commands(command_id,household_id,ledger_id,expected_revision,payload,updated_at,updated_by) VALUES(?,?,?,?,?,?,?) RETURNING expected_revision').bind(crypto.randomUUID(),h,id,expected,JSON.stringify(state),state.updated,userId).first();
  return r?{revision:expected+1}:null;
 }catch(e){if(String(e?.message||e).includes('planner_revision_conflict'))return null;throw e}
}
