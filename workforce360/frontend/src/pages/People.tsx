import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api, list as arr, ApiError, roleLabel } from '../api';
import { useAuth } from '../auth';
import { Avatar, Badge, Card, Confirm, Empty, ErrorNote, Label, Modal, PageTitle, Tabs, Toast } from '../components/ui';
import { Icon } from '../components/icons';
import { TEAM_COLORS, TEAM_IDEAS } from '../theme';

type U = { _id: string; name: string; email: string; role: keyof typeof roleLabel; designation?: string; active: boolean; team?: { _id: string; name: string } | null; shift?: { _id: string; name: string } | null };
type Member = { _id: string; name: string; email: string; designation: string; role: string };
type T = { _id: string; name: string; description?: string; color: string; head?: { _id: string; name: string } | null; members: number; people: Member[] };
type S = { _id: string; name: string; startTime: string; endTime: string; breakMinutes: number; graceMinutes: number; workingDays: number[] };
type Cred = { name: string; email: string; role: string; temporaryPassword: string };
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const message = (e: unknown, fallback = 'Something went wrong') => (e instanceof ApiError ? e.message : fallback);

/* ------------------------------------------------------------------ rows of new people */

type Row = { id: number; name: string; email: string; designation: string; asHead?: boolean };
let rowSeq = 0;
const blankRow = (): Row => ({ id: ++rowSeq, name: '', email: '', designation: '' });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const filled = (rows: Row[]) => rows.filter((r) => r.name.trim() || r.email.trim() || r.designation.trim());
const clean = (r: Row) => ({ name: r.name.trim(), email: r.email.trim().toLowerCase(), designation: r.designation.trim() || undefined });

function rowsError(rows: Row[]): string {
  for (const [i, r] of rows.entries()) {
    if (r.name.trim().length < 2) return `Person ${i + 1}: enter the full name`;
    if (!EMAIL.test(r.email.trim())) return `Person ${i + 1}: enter a valid work email`;
  }
  const emails = rows.map((r) => r.email.trim().toLowerCase());
  const twice = emails.find((e, i) => emails.indexOf(e) !== i);
  return twice ? `${twice} is listed twice` : '';
}

/** Reads one person per line: "Name, email, designation" (comma, tab or semicolon) or "Name <email>". */
function parseList(text: string) {
  const rows: Row[] = []; let skipped = 0;
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim(); if (!t) continue;
    const angle = t.match(/^(.*?)<([^>]+)>\s*(.*)$/);
    const parts = angle ? [angle[1].trim(), angle[2].trim(), angle[3].replace(/^[,;\t-]\s*/, '').trim()] : t.split(/[,\t;]/).map((x) => x.trim());
    const [name = '', email = '', designation = ''] = parts;
    if (name.length >= 2 && EMAIL.test(email)) rows.push({ id: ++rowSeq, name, email: email.toLowerCase(), designation }); else skipped++;
  }
  return { rows, skipped };
}

function PeopleRows({ rows, onChange, allowHead = false, max = 50 }: { rows: Row[]; onChange: (r: Row[]) => void; allowHead?: boolean; max?: number }) {
  const [paste, setPaste] = useState(false); const [text, setText] = useState(''); const [note, setNote] = useState('');
  const patch = (i: number, p: Partial<Row>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...p } : p.asHead ? { ...r, asHead: false } : r)));
  const remove = (i: number) => onChange(rows.length === 1 ? [blankRow()] : rows.filter((_, j) => j !== i));
  function importList() {
    const { rows: found, skipped } = parseList(text);
    if (found.length) onChange([...filled(rows), ...found].slice(0, max));
    setNote(`${found.length} ${found.length === 1 ? 'person' : 'people'} added${skipped ? `, ${skipped} ${skipped === 1 ? 'line' : 'lines'} skipped because a name or email was missing` : ''}.`);
    if (found.length) { setText(''); if (!skipped) setPaste(false); }
  }
  return (
    <div>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={r.id} className="grid gap-2 sm:grid-cols-[1.1fr_1.3fr_1fr_auto] items-center rounded border border-line bg-slate-50 p-2.5 sm:border-0 sm:bg-transparent sm:p-0">
            <input className="field" placeholder="Full name" aria-label={`Full name, person ${i + 1}`} value={r.name} onChange={(e) => patch(i, { name: e.target.value })} />
            <input className="field" type="email" placeholder="Work email" aria-label={`Work email, person ${i + 1}`} value={r.email} onChange={(e) => patch(i, { email: e.target.value })} />
            <input className="field" placeholder="Designation (optional)" aria-label={`Designation, person ${i + 1}`} value={r.designation} onChange={(e) => patch(i, { designation: e.target.value })} />
            <div className="flex items-center gap-2 justify-end">
              {allowHead && <label className="flex items-center gap-1.5 text-xs font-medium whitespace-nowrap"><input type="checkbox" checked={!!r.asHead} onChange={(e) => patch(i, { asHead: e.target.checked })} />Head</label>}
              <button type="button" className="btn btn-ghost !px-2 !py-1.5" aria-label={`Remove person ${i + 1}`} onClick={() => remove(i)}><Icon name="trash" size={15} /></button>
            </div>
          </div>))}
      </div>
      {max > 1 && <div className="flex flex-wrap gap-2 mt-3">
        <button type="button" className="btn btn-ghost" disabled={rows.length >= max} onClick={() => onChange([...rows, blankRow()])}><Icon name="plus" size={15} />Add another person</button>
        <button type="button" className="btn btn-ghost" aria-expanded={paste} onClick={() => setPaste(!paste)}>Paste a list</button>
      </div>}
      {max > 1 && paste && (
        <div className="mt-3 rounded border border-line bg-slate-50 p-3 space-y-2">
          <p className="text-sm text-slate-700">One person per line: <b className="font-medium">Name, email, designation</b>. You can copy these straight from a spreadsheet.</p>
          <textarea className="field font-mono !text-[13px]" rows={5} aria-label="List of people" placeholder={'Full name, work email, designation\nFull name, work email, designation'} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex items-center gap-3"><button type="button" className="btn btn-primary" disabled={!text.trim()} onClick={importList}>Add these people</button>{note && <span className="text-sm text-slate" role="status">{note}</span>}</div>
        </div>)}
    </div>
  );
}

/* ------------------------------------------------------------------ temporary passwords, shown once */

function Credentials({ title, items, onClose }: { title: string; items: Cred[]; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const copy = async () => {
    const text = items.map((i) => `${i.name}\t${i.email}\t${i.temporaryPassword}`).join('\n');
    setCopyFailed(false);
    try {
      if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); setCopied(true); return; }
      // Insecure contexts have no async clipboard: fall back to the legacy path.
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (!ok) throw new Error('copy failed');
      setCopied(true);
    } catch { setCopied(false); setCopyFailed(true); }
  };
  const save = () => {
    const q = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const csv = ['Name,Email,Role,Temporary password', ...items.map((i) => [i.name, i.email, i.role, i.temporaryPassword].map(q).join(','))].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'workforce360-temporary-passwords.csv' });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <Modal title={title} wide={items.length > 1} onClose={onClose}
      sub="Share these privately. They are shown only once, and each person chooses their own password at first sign in."
      footer={<>{copyFailed && <span className="mr-auto text-xs font-medium text-coral" role="status">Copy failed — please select the passwords and copy manually.</span>}<button className="btn btn-ghost" onClick={copy}><Icon name="copy" size={15} />{copied ? 'Copied' : items.length > 1 ? 'Copy all' : 'Copy password'}</button>
        {items.length > 1 && <button className="btn btn-ghost" onClick={save}><Icon name="download" size={15} />Download CSV</button>}
        <button className="btn btn-primary" onClick={onClose}>Done</button></>}>
      <div className="table-wrap rounded border border-line">
        <table className="t"><thead><tr><th>Person</th><th>Role</th><th>Temporary password</th></tr></thead><tbody>
          {items.map((i) => (<tr key={i.email}><td><b className="font-medium">{i.name}</b><span className="block text-xs text-slate break-all">{i.email}</span></td>
            <td>{i.role === 'team_head' ? <Badge tone="warn">Team head</Badge> : <Badge tone="neutral">{i.role === 'admin' ? 'Admin' : 'Employee'}</Badge>}</td>
            <td><code className="font-mono text-[13px] font-semibold break-all select-all">{i.temporaryPassword}</code></td></tr>))}
        </tbody></table>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ build a team in one go */

function TeamBuilder({ people, shifts, teamNames, onClose, onDone }: { people: U[]; shifts: S[]; teamNames: string[]; onClose: () => void; onDone: (creds: Cred[]) => void }) {
  const steps = ['Team', 'Team head', 'Members'];
  const [step, setStep] = useState(0);
  const [team, setTeam] = useState({ name: '', description: '', color: TEAM_COLORS[teamNames.length % TEAM_COLORS.length] });
  const [headMode, setHeadMode] = useState<'later' | 'existing' | 'new'>('later');
  const [headId, setHeadId] = useState('');
  const [newHead, setNewHead] = useState<Row>(blankRow());
  const [picked, setPicked] = useState<string[]>([]); const [q, setQ] = useState('');
  const [rows, setRows] = useState<Row[]>([blankRow()]); const [shift, setShift] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);

  const nameTaken = teamNames.some((n) => n.toLowerCase() === team.name.trim().toLowerCase());
  const pool = people.filter((u) => u.role !== 'admin' && u.active);
  const roster = pool.filter((u) => u._id !== headId && (!q || `${u.name} ${u.email}`.toLowerCase().includes(q.toLowerCase())));
  const fresh = filled(rows);
  const ideas = TEAM_IDEAS.filter((n) => !teamNames.some((x) => x.toLowerCase() === n.toLowerCase()));

  function check(at: number) {
    if (at === 0) return team.name.trim().length < 2 ? 'Give the team a name of at least two letters' : nameTaken ? 'A team with that name already exists' : '';
    if (at === 1) return headMode === 'existing' && !headId ? 'Choose who will lead the team, or pick "Decide later"' : headMode === 'new' ? rowsError([newHead]) : '';
    return rowsError(fresh);
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    const problem = check(step); setErr(problem); if (problem) return;
    if (step < steps.length - 1) { setStep(step + 1); return; }
    setBusy(true);
    try {
      const r = await api<{ credentials: Cred[] }>('/teams/build', { method: 'POST', body: {
        name: team.name.trim(), description: team.description.trim() || undefined, color: team.color, shift: shift || null,
        ...(headMode === 'existing' ? { head: headId } : {}), ...(headMode === 'new' ? { newHead: clean(newHead) } : {}),
        members: picked.filter((id) => id !== headId), newMembers: fresh.map(clean),
      } });
      onDone(r.credentials);
    } catch (x) { setErr(message(x, 'Could not create the team')); setBusy(false); }
  }

  const headName = headMode === 'existing' ? pool.find((u) => u._id === headId)?.name : headMode === 'new' ? newHead.name.trim() : '';
  const total = picked.length + fresh.length + (headMode === 'later' ? 0 : 1);
  return (
    <Modal title="Create a team" wide onClose={onClose}
      sub="Name the team, choose who leads it, and add its people. New people get a temporary password automatically."
      footer={<>
        <span className="mr-auto text-sm text-slate" aria-live="polite">{team.name.trim() ? <><b className="text-ink font-medium">{team.name.trim()}</b>{headName ? `, led by ${headName}` : ''}, {total} {total === 1 ? 'person' : 'people'}</> : ''}</span>
        {step > 0 && <button type="button" className="btn btn-ghost" onClick={() => { setErr(''); setStep(step - 1); }}>Back</button>}
        <button type="submit" form="team-builder" className="btn btn-brass" disabled={busy}>{step < steps.length - 1 ? 'Continue' : busy ? 'Creating…' : 'Create team'}</button></>}>
      <ol className="flex gap-2 sm:gap-4 mb-5 text-sm" aria-label="Progress">
        {steps.map((s, i) => (
          <li key={s} className={`flex-1 border-t-2 pt-2 ${i === step ? 'border-brass text-ink font-semibold' : i < step ? 'border-teal text-teal' : 'border-line text-slate'}`} aria-current={i === step ? 'step' : undefined}>{i < step ? '✓ ' : ''}{s}</li>))}
      </ol>
      <form id="team-builder" onSubmit={submit} className="space-y-4">
        {step === 0 && (<>
          <Label text="Team name"><input className="field" autoFocus required minLength={2} maxLength={60} value={team.name} onChange={(e) => setTeam({ ...team, name: e.target.value })} placeholder="For example: Development" /></Label>
          {ideas.length > 0 && <div><p className="text-xs text-slate mb-1.5">Common teams</p><div className="flex flex-wrap gap-1.5">{ideas.map((n) => <button type="button" key={n} className="chip" aria-pressed={team.name === n} onClick={() => setTeam({ ...team, name: n })}>{n}</button>)}</div></div>}
          <Label text="What the team does (optional)"><input className="field" maxLength={160} value={team.description} onChange={(e) => setTeam({ ...team, description: e.target.value })} placeholder="Builds and maintains our web products" /></Label>
          <div><span className="block text-sm font-medium text-slate-700 mb-1.5">Team colour</span>
            <div className="flex gap-2.5" role="radiogroup" aria-label="Team colour">{TEAM_COLORS.map((c) => <button type="button" key={c} role="radio" aria-checked={team.color === c} aria-label={`Colour ${c}`} onClick={() => setTeam({ ...team, color: c })} className="size-8 rounded-full" style={{ background: c, outline: team.color === c ? `2px solid ${c}` : 'none', outlineOffset: 3 }} />)}</div></div>
        </>)}

        {step === 1 && (<>
          <div className="grid sm:grid-cols-3 gap-2" role="radiogroup" aria-label="Team head">
            {([['existing', 'Someone already added', 'Pick from your people'], ['new', 'A new person', 'Create their account now'], ['later', 'Decide later', 'You can assign a head any time']] as const).map(([v, t, d]) => (
              <button key={v} type="button" role="radio" aria-checked={headMode === v} onClick={() => setHeadMode(v)} className={`text-left rounded border p-3 transition ${headMode === v ? 'border-brass bg-brass/10' : 'border-line bg-white hover:border-brass'}`}>
                <b className="block text-sm">{t}</b><span className="text-xs text-slate">{d}</span></button>))}
          </div>
          {headMode === 'existing' && (
            <Label text="Team head"><select className="field" value={headId} onChange={(e) => setHeadId(e.target.value)}><option value="">Choose a person</option>
              {pool.map((u) => <option key={u._id} value={u._id}>{u.name}{u.team ? ` (now in ${u.team.name})` : ''}</option>)}</select></Label>)}
          {headMode === 'new' && <PeopleRows rows={[newHead]} onChange={(r) => setNewHead(r[0] ?? blankRow())} max={1} />}
          <p className="text-xs text-slate">The head is also a member of the team and can approve leave, mark attendance and assign work for it. A team has exactly one head.</p>
        </>)}

        {step === 2 && (<>
          <section>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2"><h3 className="text-base font-semibold">People already added</h3><span className="text-xs text-slate">{picked.length} chosen</span></div>
            {pool.length === 0 ? <p className="text-sm text-slate rounded border border-dashed border-line p-3">Nobody has been added yet. Add new people below instead.</p> : (<>
              <input className="field mb-2" placeholder="Search by name or email" aria-label="Search people" value={q} onChange={(e) => setQ(e.target.value)} />
              <div className="rounded border border-line max-h-44 overflow-auto divide-y divide-line">{roster.length === 0 && <p className="text-sm text-slate p-3">No one matches.</p>}
                {roster.map((u) => <label key={u._id} className="flex items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50 cursor-pointer"><input type="checkbox" checked={picked.includes(u._id)} onChange={(e) => setPicked(e.target.checked ? [...picked, u._id] : picked.filter((x) => x !== u._id))} />
                  <span className="flex-1 min-w-0"><b className="font-medium">{u.name}</b><span className="block text-xs text-slate truncate">{u.designation || u.email}</span></span><span className="text-xs text-slate">{u.team?.name ?? 'No team'}</span></label>)}</div>
              <p className="text-xs text-slate mt-1">People who are in another team move to this one.</p></>)}
          </section>
          <section>
            <h3 className="text-base font-semibold mb-2">New people</h3>
            <PeopleRows rows={rows} onChange={setRows} />
            {shifts.length > 0 && fresh.length > 0 && <div className="mt-3 max-w-xs"><Label text="Shift for the new people"><select className="field" value={shift} onChange={(e) => setShift(e.target.value)}><option value="">Default (09:00 to 18:00)</option>{shifts.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</select></Label></div>}
          </section>
        </>)}
        <ErrorNote message={err} />
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ add new people to a team that exists */

function AddPeople({ team, admin, shifts, onClose, onDone }: { team: { _id: string; name: string; head?: { name: string } | null }; admin: boolean; shifts: S[]; onClose: () => void; onDone: (creds: Cred[]) => void }) {
  const [rows, setRows] = useState<Row[]>([blankRow()]); const [shift, setShift] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const list = filled(rows);
  const makesHead = list.some((r) => r.asHead);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!list.length) { setErr('Enter at least one person'); return; }
    const problem = rowsError(list); setErr(problem); if (problem) return;
    setBusy(true);
    try {
      const r = await api<{ credentials: Cred[] }>(`/teams/${admin ? team._id : 'mine'}/people`, { method: 'POST', body: { people: list.map((p) => ({ ...clean(p), asHead: p.asHead || undefined })), shift: shift || null } });
      onDone(r.credentials);
    } catch (x) { setErr(message(x, 'Could not add these people')); setBusy(false); }
  }
  return (
    <Modal title={admin ? `Add people to ${team.name}` : 'Add employees to your team'} wide onClose={onClose}
      sub="Each person gets a temporary password to share with them. Add one, or several at once."
      footer={<><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button type="submit" form="add-people" className="btn btn-primary" disabled={busy}>{busy ? 'Adding…' : `Add ${list.length > 1 ? `${list.length} people` : 'person'}`}</button></>}>
      <form id="add-people" onSubmit={submit} className="space-y-4">
        <PeopleRows rows={rows} onChange={setRows} allowHead={admin} />
        {makesHead && team.head && <p className="text-sm text-brass-dark bg-brass/10 border border-brass/30 rounded px-3 py-2">{team.head.name} will stay in {team.name} as an employee when the new head takes over.</p>}
        {shifts.length > 0 && <div className="max-w-xs"><Label text="Shift"><select className="field" value={shift} onChange={(e) => setShift(e.target.value)}><option value="">Default (09:00 to 18:00)</option>{shifts.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</select></Label></div>}
        <ErrorNote message={err} />
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ a single account (any role) */

function AddPerson({ teams, shifts, onClose, onDone }: { teams: T[]; shifts: S[]; onClose: () => void; onDone: (creds: Cred[]) => void }) {
  const [f, setF] = useState({ name: '', email: '', designation: '', role: 'employee', team: '', shift: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const r = await api<{ temporaryPassword: string }>('/users', { method: 'POST', body: { ...f, name: f.name.trim(), team: f.team || null, shift: f.shift || null, designation: f.designation.trim() || undefined } });
      onDone([{ name: f.name.trim(), email: f.email.trim().toLowerCase(), role: f.role, temporaryPassword: r.temporaryPassword }]);
    } catch (x) { setErr(message(x, 'Could not add this person')); setBusy(false); }
  }
  return (
    <Modal title="Add a person" onClose={onClose} sub="Use this for admins, or for one person with a specific role, team and shift."
      footer={<><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button type="submit" form="add-person" className="btn btn-primary" disabled={busy}>{busy ? 'Adding…' : 'Add and create password'}</button></>}>
      <form id="add-person" onSubmit={submit} className="grid sm:grid-cols-2 gap-3">
        <Label text="Full name"><input className="field" autoFocus required minLength={2} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Label>
        <Label text="Work email"><input className="field" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Label>
        <Label text="Designation (optional)"><input className="field" value={f.designation} onChange={(e) => setF({ ...f, designation: e.target.value })} /></Label>
        <Label text="Role"><select className="field" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}><option value="employee">Employee</option><option value="team_head">Team head</option><option value="admin">Admin</option></select></Label>
        {f.role !== 'admin' && <Label text={f.role === 'team_head' ? 'Team to lead' : 'Team'}><select className="field" required={f.role === 'team_head'} value={f.team} onChange={(e) => setF({ ...f, team: e.target.value })}><option value="">{f.role === 'team_head' ? 'Choose a team' : 'No team'}</option>{teams.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}</select></Label>}
        {f.role !== 'admin' && <Label text="Shift"><select className="field" value={f.shift} onChange={(e) => setF({ ...f, shift: e.target.value })}><option value="">Default (09:00 to 18:00)</option>{shifts.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</select></Label>}
        <div className="sm:col-span-2"><ErrorNote message={err} /></div>
      </form>
    </Modal>
  );
}

function EditPerson({ person, onClose, onSaved }: { person: U; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ name: person.name, email: person.email, designation: person.designation ?? '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api(`/users/${person._id}`, { method: 'PATCH', body: { name: f.name.trim(), email: f.email.trim().toLowerCase(), designation: f.designation.trim() } }); onSaved(); }
    catch (x) { setErr(message(x, 'Could not save')); setBusy(false); }
  }
  return (
    <Modal title={`Edit ${person.name}`} onClose={onClose} footer={<><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button type="submit" form="edit-person" className="btn btn-primary" disabled={busy}>Save changes</button></>}>
      <form id="edit-person" onSubmit={submit} className="space-y-3">
        <Label text="Full name"><input className="field" autoFocus required minLength={2} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Label>
        <Label text="Work email"><input className="field" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Label>
        <Label text="Designation"><input className="field" value={f.designation} onChange={(e) => setF({ ...f, designation: e.target.value })} /></Label>
        <ErrorNote message={err} />
      </form>
    </Modal>
  );
}

function ResetPassword({ person, onClose, onDone }: { person: U; onClose: () => void; onDone: (creds: Cred[]) => void }) {
  const [custom, setCustom] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function go(generated: boolean) {
    if (busy) return; // a double-click must not fire two resets (the second would invalidate the first password)
    setErr(''); setBusy(true);
    try {
      const r = await api<{ temporaryPassword: string; email: string }>(`/users/${person._id}/reset-password`, { method: 'POST', body: generated ? {} : { password: custom } });
      onDone([{ name: person.name, email: r.email, role: person.role, temporaryPassword: r.temporaryPassword }]);
    } catch (x) { setErr(message(x, 'Could not reset the password')); } finally { setBusy(false); }
  }
  return (
    <Modal title={`Reset password for ${person.name}`} onClose={onClose} sub="They are signed out everywhere and must choose a new password at their next sign in.">
      <div className="space-y-4">
        <button className="btn btn-primary w-full" disabled={busy} onClick={() => go(true)}>Generate a temporary password</button>
        <div className="text-center text-xs text-slate">or</div>
        <Label text="Set a specific temporary password (10+ characters, letters and numbers)"><input className="field" type="text" autoComplete="off" value={custom} onChange={(e) => setCustom(e.target.value)} /></Label>
        <ErrorNote message={err} />
        <div className="flex gap-2"><button className="btn btn-dark" disabled={busy || custom.length < 10} onClick={() => go(false)}>Use this password</button><button className="btn btn-ghost" onClick={onClose}>Cancel</button></div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ teams */

function TeamCard({ t, pool, onPatch, onAdd, onDelete }: { t: T; pool: U[]; onPatch: (id: string, body: object) => void; onAdd: (t: T) => void; onDelete: (t: T) => void }) {
  const [edit, setEdit] = useState<{ name: string; description: string; color: string } | null>(null);
  const head = t.people.find((p) => p._id === t.head?._id);
  const outside = pool.filter((u) => u.team?._id !== t._id);
  return (
    <article className="card card-hover overflow-hidden flex flex-col">
      <div className="h-2" style={{ background: `linear-gradient(90deg, ${t.color}, ${t.color}77)` }} />
      <div className="p-4 sm:p-5 space-y-4 flex-1">
        {edit ? (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onPatch(t._id, edit); setEdit(null); }}>
            <input className="field" aria-label="Team name" required minLength={2} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            <input className="field" aria-label="Description" maxLength={160} placeholder="What the team does" value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
            <div className="flex gap-2" role="radiogroup" aria-label="Team colour">{TEAM_COLORS.map((c) => <button type="button" key={c} role="radio" aria-checked={edit.color === c} aria-label={`Colour ${c}`} onClick={() => setEdit({ ...edit, color: c })} className="size-6 rounded-full" style={{ background: c, outline: edit.color === c ? `2px solid ${c}` : 'none', outlineOffset: 2 }} />)}</div>
            <div className="flex gap-2"><button className="btn btn-primary !py-1.5">Save</button><button type="button" className="btn btn-ghost !py-1.5" onClick={() => setEdit(null)}>Cancel</button></div>
          </form>) : (<>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0"><h3 className="text-xl font-semibold leading-tight">{t.name}</h3><p className="text-sm text-slate mt-0.5">{t.description || 'No description yet'}</p></div>
            <span className="text-xs font-bold rounded-full px-2.5 py-1 shrink-0 ring-1" style={{ background: `${t.color}1a`, color: t.color, boxShadow: `inset 0 0 0 1px ${t.color}33` }}>{t.members} {t.members === 1 ? 'person' : 'people'}</span>
          </div>
          {t.people.length > 0 && (
            <div className="flex items-center mt-3" aria-label={`${t.members} members`}>
              <div className="flex -space-x-2.5">{t.people.slice(0, 6).map((p) => <Avatar key={p._id} name={p.name} color={t.color} size={30} />)}</div>
              {t.people.length > 6 && <span className="ml-2 text-xs font-semibold text-slate">+{t.people.length - 6} more</span>}
            </div>)}
          </>)}

        <div className="rounded border border-line bg-slate-50 p-3">
          <p className="text-xs font-semibold text-slate mb-2 flex items-center gap-1.5"><Icon name="crown" size={14} />Team head</p>
          {head ? <div className="flex items-center gap-3 mb-2"><Avatar name={head.name} color={t.color} /><div className="min-w-0"><p className="font-medium truncate">{head.name}</p><p className="text-xs text-slate truncate">{head.designation || head.email}</p></div></div>
            : <p className="text-sm text-brass-dark mb-2">No head yet. Leave requests from this team have no one to decide them.</p>}
          <select className="field !py-1.5" aria-label={`Team head of ${t.name}`} value={t.head?._id ?? ''} onChange={(e) => onPatch(t._id, { head: e.target.value || null })}>
            <option value="">{head ? 'Remove the head' : 'Choose a head'}</option>
            {pool.map((u) => <option key={u._id} value={u._id}>{u.name}{u.team && u.team._id !== t._id ? ` (now in ${u.team.name})` : ''}</option>)}
          </select>
        </div>

        <div>
          <p className="text-xs font-semibold text-slate mb-2">Members</p>
          <div className="flex flex-wrap gap-1.5">{t.people.length === 0 && <span className="text-sm text-slate">No members yet.</span>}
            {t.people.map((p) => (
              <span key={p._id} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 pl-1 pr-2 py-1 text-xs" title={p.designation || p.email}>
                <Avatar name={p.name} color={t.color} size={20} />{p.name}{p._id === t.head?._id && <b className="text-brass-dark">head</b>}
                <button className="rounded-full hover:bg-slate-200 size-4 grid place-items-center leading-none" aria-label={`Remove ${p.name} from ${t.name}`} onClick={() => onPatch(t._id, { removeMembers: [p._id] })}>×</button>
              </span>))}</div>
          {outside.length > 0 && <select className="field mt-3 !py-1.5" aria-label={`Move a person into ${t.name}`} value="" onChange={(e) => e.target.value && onPatch(t._id, { addMembers: [e.target.value] })}>
            <option value="">Move an existing person in…</option>{outside.map((u) => <option key={u._id} value={u._id}>{u.name}{u.team ? ` (from ${u.team.name})` : ''}</option>)}</select>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 px-4 sm:px-5 py-3 border-t border-line bg-slate-50">
        <button className="btn btn-primary !py-1.5" onClick={() => onAdd(t)}><Icon name="userplus" size={15} />Add people</button>
        <button className="btn btn-ghost !py-1.5" onClick={() => setEdit({ name: t.name, description: t.description ?? '', color: t.color })}><Icon name="edit" size={15} />Edit</button>
        <button className="btn btn-danger !py-1.5 ml-auto" onClick={() => onDelete(t)}><Icon name="trash" size={15} />Delete</button>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ page */

export default function People() {
  const { user } = useAuth(); const admin = user!.role === 'admin';
  const [tab, setTab] = useState<'teams' | 'people' | 'shifts'>('teams');
  const [users, setUsers] = useState<U[]>([]); const [teams, setTeams] = useState<T[]>([]); const [shifts, setShifts] = useState<S[]>([]);
  const [err, setErr] = useState(''); const [ready, setReady] = useState(false); const [toast, setToast] = useState('');
  const [q, setQ] = useState(''); const [roleF, setRoleF] = useState(''); const [teamF, setTeamF] = useState('');
  const [creds, setCreds] = useState<{ title: string; items: Cred[] } | null>(null);
  const [dialog, setDialog] = useState<null | { kind: 'builder' } | { kind: 'person' } | { kind: 'add'; team: T } | { kind: 'edit'; user: U } | { kind: 'reset'; user: U }>(null);
  const [confirm, setConfirm] = useState<null | { title: string; body: string; action: string; danger?: boolean; run: () => void }>(null);
  const [ns, setNs] = useState({ name: '', startTime: '09:00', endTime: '18:00', breakMinutes: 60, graceMinutes: 10, workingDays: [1, 2, 3, 4, 5] });

  const loadSeq = useRef(0);
  const load = useCallback(() => {
    const mine = ++loadSeq.current;
    const stale = () => loadSeq.current !== mine;
    // Normalise defensively: legacy records may use fullName/isActive/ADMIN or lack arrays.
    // A record without an id or any usable name is skipped rather than crashing the page.
    const normRef = (v: U['team']) => (v && typeof v === 'object' ? { _id: String((v as { _id?: unknown })._id ?? ''), name: String((v as { name?: unknown }).name ?? '') } : null);
    api<{ users: U[] }>('/users').then((r) => { if (stale()) return; setErr(''); setUsers(arr<any>(r?.users).flatMap((u) => {
      if (!u?._id) return [];
      const role = String(u.role ?? '').toLowerCase().replace(/[-\s]/g, '_');
      return [{ _id: String(u._id), name: String(u.name || u.fullName || String(u.email ?? '').split('@')[0] || 'Unnamed'), email: String(u.email ?? ''), role: (role === 'admin' || role === 'team_head' ? role : 'employee') as U['role'], designation: u.designation, active: typeof u.active === 'boolean' ? u.active : u.isActive !== false, team: normRef(u.team), shift: normRef(u.shift) }];
    })); }).catch((e) => { if (!stale()) setErr(message(e)); });
    api<{ teams: T[] }>('/teams').then((r) => { if (stale()) return; setTeams(arr<any>(r?.teams).filter((t) => t?._id).map((t) => {
      const people = arr<any>(t.people).filter((p) => p?._id).map((p) => ({ _id: String(p._id), name: String(p.name || p.fullName || String(p.email ?? '').split('@')[0] || 'Unnamed'), email: String(p.email ?? ''), designation: String(p.designation ?? ''), role: String(p.role ?? 'employee') }));
      return { _id: String(t._id), name: String(t.name || 'Unnamed team'), description: t.description ?? '', color: typeof t.color === 'string' && /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : '#4338CA', head: t.head && typeof t.head === 'object' && t.head._id ? { _id: String(t.head._id), name: String(t.head.name || t.head.fullName || 'Unnamed') } : null, people, members: typeof t.members === 'number' ? t.members : people.length };
    })); }).finally(() => { if (!stale()) setReady(true); }).catch((e) => { if (!stale()) setErr(message(e)); });
    api<{ shifts: S[] }>('/shifts').then((r) => { if (stale()) return; setShifts(arr<any>(r?.shifts).filter((s) => s?._id).map((s) => ({ _id: String(s._id), name: String(s.name || 'Shift'), startTime: String(s.startTime || '09:00'), endTime: String(s.endTime || '18:00'), breakMinutes: typeof s.breakMinutes === 'number' ? s.breakMinutes : Number(s.breakDurationMinutes ?? 60), graceMinutes: typeof s.graceMinutes === 'number' ? s.graceMinutes : Number(s.lateThresholdMinutes ?? 10), workingDays: arr<number>(s.workingDays).length ? arr<number>(s.workingDays) : arr<number>(s.workDays).length ? arr<number>(s.workDays) : [1, 2, 3, 4, 5] }))); }).catch(() => {});
  }, []);
  useEffect(load, [load]);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);
  const say = (text: string) => {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2600);
  };
  const run = async (fn: () => Promise<unknown>, done?: string) => { setErr(''); try { await fn(); load(); if (done) say(done); } catch (e) { setErr(message(e, 'Failed')); } };
  const patch = (id: string, body: object, done = 'Saved') => run(() => api(`/users/${id}`, { method: 'PATCH', body }), done);
  const patchTeam = (id: string, body: object) => run(() => api(`/teams/${id}`, { method: 'PATCH', body }), 'Team updated');
  const showCreds = (title: string, items: Cred[]) => { setDialog(null); load(); if (items.length) setCreds({ title, items }); };
  const addShift = (e: FormEvent) => { e.preventDefault(); run(async () => { await api('/shifts', { method: 'POST', body: ns }); }, 'Shift created'); };

  const pool = useMemo(() => users.filter((u) => u.role !== 'admin' && u.active), [users]);
  const list = useMemo(() => users.filter((u) => (!q || `${u.name} ${u.email} ${u.designation ?? ''}`.toLowerCase().includes(q.toLowerCase())) && (!roleF || u.role === roleF) && (!teamF || (teamF === 'none' ? !u.team : u.team?._id === teamF))), [users, q, roleF, teamF]);
  const canReset = (u: U) => u._id !== user!.id && (admin || u.role === 'employee');
  const ownTeam = teams[0];
  const noHead = teams.filter((t) => !t.head).length;
  const unassigned = pool.filter((u) => !u.team).length;

  const askDeleteTeam = (t: T) => {
    if (t.members > 0) { setErr(`${t.name} still has ${t.members} ${t.members === 1 ? 'person' : 'people'}. Remove them with the × beside each name or move them to another team, then delete the team.`); return; }
    setConfirm({ title: `Delete ${t.name}?`, body: 'The team is removed. This cannot be undone.', action: 'Delete team', danger: true, run: () => run(() => api(`/teams/${t._id}`, { method: 'DELETE' }), 'Team deleted') });
  };

  const actions = (u: U) => (<>
              {admin && <button className="btn btn-ghost !py-1" onClick={() => setDialog({ kind: 'edit', user: u })}><Icon name="edit" size={14} />Edit</button>}
              {canReset(u) && <button className="btn btn-ghost !py-1" onClick={() => setDialog({ kind: 'reset', user: u })}><Icon name="key" size={14} />Reset password</button>}
              {admin && u._id !== user!.id && <button className="btn btn-ghost !py-1" onClick={() => u.active ? setConfirm({ title: `Deactivate ${u.name}?`, body: 'They are signed out at once and cannot sign in. If they lead a team, that team will have no head. You can activate them again later.', action: 'Deactivate', danger: true, run: () => patch(u._id, { active: false }, `${u.name} deactivated`) }) : patch(u._id, { active: true }, `${u.name} activated`)}>{u.active ? 'Deactivate' : 'Activate'}</button>}
  </>);

  const peopleTable = (
    <Card className="!p-0 overflow-hidden">
      <div className="p-4 border-b border-line flex flex-wrap gap-2 items-center">
        <span className="relative !w-full sm:!w-72">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"><Icon name="search" size={16} /></span>
          <input className="field !pl-9" placeholder="Search by name, email or designation" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" />
        </span>
        {admin && <select className="field !w-auto" aria-label="Filter by role" value={roleF} onChange={(e) => setRoleF(e.target.value)}><option value="">All roles</option><option value="admin">Admins</option><option value="team_head">Team heads</option><option value="employee">Employees</option></select>}
        {admin && <select className="field !w-auto" aria-label="Filter by team" value={teamF} onChange={(e) => setTeamF(e.target.value)}><option value="">All teams</option><option value="none">No team</option>{teams.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}</select>}
        <span className="text-sm text-slate ml-auto">{list.length} of {users.length}</span>
      </div>
      <div className="table-wrap hidden md:block">{list.length === 0 ? <Empty>No one matches these filters.</Empty> :
        <table className="t"><thead><tr><th>Person</th><th>Role</th>{admin && <th>Team</th>}{admin && <th>Shift</th>}<th>Status</th><th>Actions</th></tr></thead><tbody>
          {list.map((u) => (<tr key={u._id}>
            <td><div className="flex items-center gap-3"><Avatar name={u.name} color="#4338CA" size={34} /><div className="min-w-0"><b className="font-medium">{u.name}</b><span className="block text-xs text-slate">{u.email}{u.designation ? `, ${u.designation}` : ''}</span></div></div></td>
            <td><Badge tone={u.role === 'admin' ? 'info' : u.role === 'team_head' ? 'warn' : 'neutral'}>{roleLabel[u.role]}</Badge></td>
            {admin && <td>{u.role === 'admin' ? '' : <select aria-label={`${u.name} team`} className="field !py-1 !w-40" value={u.team?._id ?? ''} onChange={(e) => patch(u._id, { team: e.target.value || null })}><option value="">No team</option>{teams.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}</select>}</td>}
            {admin && <td>{u.role === 'admin' ? '' : <select aria-label={`${u.name} shift`} className="field !py-1 !w-36" value={u.shift?._id ?? ''} onChange={(e) => patch(u._id, { shift: e.target.value || null })}><option value="">Default</option>{shifts.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}</select>}</td>}
            <td><Badge tone={u.active ? 'ok' : 'neutral'}>{u.active ? 'Active' : 'Inactive'}</Badge></td>
            <td className="whitespace-nowrap space-x-1">{actions(u)}</td></tr>))}
        </tbody></table>}</div>
      <ul className="md:hidden divide-y divide-line">
        {list.length === 0 && <li><Empty>No one matches these filters.</Empty></li>}
        {list.map((u) => (
          <li key={u._id} className="p-4 space-y-3">
            <div className="flex items-start gap-3"><Avatar name={u.name} color="#4338CA" size={40} />
              <div className="min-w-0 flex-1"><b className="font-medium block">{u.name}</b><span className="block text-xs text-slate break-all">{u.email}</span>{u.designation && <span className="block text-xs text-slate">{u.designation}</span>}</div>
              <div className="flex flex-col items-end gap-1"><Badge tone={u.role === 'admin' ? 'info' : u.role === 'team_head' ? 'warn' : 'neutral'}>{roleLabel[u.role]}</Badge><Badge tone={u.active ? 'ok' : 'neutral'}>{u.active ? 'Active' : 'Inactive'}</Badge></div></div>
            {admin && u.role !== 'admin' && <div className="grid grid-cols-2 gap-2">
              <select aria-label={`${u.name} team`} className="field !py-2" value={u.team?._id ?? ''} onChange={(e) => patch(u._id, { team: e.target.value || null })}><option value="">No team</option>{teams.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}</select>
              <select aria-label={`${u.name} shift`} className="field !py-2" value={u.shift?._id ?? ''} onChange={(e) => patch(u._id, { shift: e.target.value || null })}><option value="">Default shift</option>{shifts.map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}</select></div>}
            <div className="flex flex-wrap gap-2">{actions(u)}</div>
          </li>))}
      </ul>
    </Card>
  );

  return (
    <>
      <PageTitle title={admin ? 'People and teams' : 'My team'}
        sub={admin ? 'Build teams with a head and members in one step, add people, and set working shifts.' : 'Add employees to your team and reset their passwords.'}
        action={admin ? <button className="btn btn-brass" onClick={() => setDialog({ kind: 'builder' })}><Icon name="plus" size={16} />Create a team</button>
          : ownTeam ? <button className="btn btn-brass" onClick={() => setDialog({ kind: 'add', team: ownTeam })}><Icon name="userplus" size={16} />Add employees</button> : undefined} />
      {admin && <Tabs value={tab} onChange={setTab} options={[['teams', 'Teams', teams.length], ['people', 'People', users.length], ['shifts', 'Shifts', shifts.length]]} />}
      <div className="mb-4"><ErrorNote message={err} /></div>

      {dialog?.kind === 'builder' && <TeamBuilder people={users} shifts={shifts} teamNames={teams.map((t) => t.name)} onClose={() => setDialog(null)} onDone={(c) => showCreds('Team created. Share these passwords', c)} />}
      {dialog?.kind === 'person' && <AddPerson teams={teams} shifts={shifts} onClose={() => setDialog(null)} onDone={(c) => showCreds('Account created', c)} />}
      {dialog?.kind === 'add' && <AddPeople team={dialog.team} admin={admin} shifts={shifts} onClose={() => setDialog(null)} onDone={(c) => showCreds('People added. Share these passwords', c)} />}
      {dialog?.kind === 'edit' && <EditPerson person={dialog.user} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); load(); say('Changes saved'); }} />}
      {dialog?.kind === 'reset' && <ResetPassword person={dialog.user} onClose={() => setDialog(null)} onDone={(c) => showCreds(`Password reset for ${dialog.user.name}`, c)} />}
      {creds && <Credentials title={creds.title} items={creds.items} onClose={() => setCreds(null)} />}
      {confirm && <Confirm {...confirm} onNo={() => setConfirm(null)} onYes={() => { const go = confirm.run; setConfirm(null); go(); }} />}

      {!admin && <>
        {ownTeam && <div className="card overflow-hidden mb-5"><div className="h-1.5" style={{ background: ownTeam.color }} /><div className="p-4 flex flex-wrap items-center gap-3 justify-between"><div><h2 className="text-xl font-semibold">{ownTeam.name}</h2><p className="text-sm text-slate">{ownTeam.members} {ownTeam.members === 1 ? 'person' : 'people'}{ownTeam.description ? `. ${ownTeam.description}` : ''}</p></div></div></div>}
        {peopleTable}
      </>}

      <Toast message={toast} />
      {admin && tab === 'teams' && !ready && (
        <div role="status" aria-label="Loading teams">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-28" />)}</div>
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-64" />)}</div>
        </div>)}
      {admin && tab === 'teams' && ready && (<>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
          {([['Teams', teams.length, '#8B5CF6', 'users', ''], ['People', pool.length, '#14B8A6', 'users', ''], ['Not in a team', unassigned, '#7C3AED', 'alert', unassigned ? 'text-brass-dark' : ''], ['Teams without a head', noHead, '#F43F5E', 'crown', noHead ? 'text-coral' : '']] as const).map(([l, v, color, icon, c]) => (
            <div key={l} className="card card-hover relative overflow-hidden p-4">
              <span className="absolute inset-x-0 top-0 h-1" style={{ background: `linear-gradient(90deg, ${color}, ${color}55)` }} aria-hidden />
              <span className="grid size-9 place-items-center rounded-xl ring-1 mb-2.5" style={{ background: `linear-gradient(135deg, ${color}26, ${color}0d)`, color, boxShadow: `inset 0 0 0 1px ${color}30` }}><Icon name={icon} size={17} /></span>
              <p className={`text-3xl font-display font-semibold tabular-nums ${c}`}>{v}</p><p className="text-sm text-slate mt-0.5 font-medium">{l}</p>
            </div>))}
        </div>
        {teams.length === 0 ? (
          <Card className="text-center !py-14 border-dashed">
            <span className="mx-auto mb-4 grid size-16 place-items-center rounded-full bg-gradient-to-br from-brass/20 to-brass/5 text-brass-dark ring-1 ring-brass/30 shadow-inner"><Icon name="users" size={28} /></span>
            <h2 className="text-2xl font-semibold">Build your first team</h2><p className="text-sm text-slate mt-1.5 mb-6 max-w-md mx-auto leading-relaxed">Name a team such as Development, choose its head, and add its people. You can create new accounts as you go.</p>
            <button className="btn btn-brass !px-6 !py-2.5" onClick={() => setDialog({ kind: 'builder' })}><Icon name="plus" size={16} />Create a team</button></Card>) : (
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">{teams.map((t) => <TeamCard key={t._id} t={t} pool={pool} onPatch={patchTeam} onAdd={(x) => setDialog({ kind: 'add', team: x })} onDelete={askDeleteTeam} />)}</div>)}
      </>)}

      {admin && tab === 'people' && (<>
        <div className="flex justify-end mb-3"><button className="btn btn-ghost" onClick={() => setDialog({ kind: 'person' })}><Icon name="userplus" size={16} />Add a person</button></div>
        {peopleTable}
      </>)}

      {admin && tab === 'shifts' && (<>
        <Card className="mb-4"><h2 className="font-semibold text-lg mb-3">Create a shift</h2><form onSubmit={addShift} className="grid sm:grid-cols-4 gap-3 items-end">
          <Label text="Shift name"><input className="field" required value={ns.name} onChange={(e) => setNs({ ...ns, name: e.target.value })} /></Label>
          <Label text="Starts"><input className="field" type="time" value={ns.startTime} onChange={(e) => setNs({ ...ns, startTime: e.target.value })} /></Label>
          <Label text="Ends (earlier than start means overnight)"><input className="field" type="time" value={ns.endTime} onChange={(e) => setNs({ ...ns, endTime: e.target.value })} /></Label>
          <Label text="Break (minutes)"><input className="field" type="number" min={0} max={180} value={ns.breakMinutes} onChange={(e) => setNs({ ...ns, breakMinutes: +e.target.value })} /></Label>
          <Label text="Grace before late (minutes)"><input className="field" type="number" min={0} max={120} value={ns.graceMinutes} onChange={(e) => setNs({ ...ns, graceMinutes: +e.target.value })} /></Label>
          <fieldset className="sm:col-span-2 flex flex-wrap gap-3 text-sm"><legend className="sr-only">Working days</legend>
            {DAYS.map((d, i) => <label key={d} className="flex items-center gap-1"><input type="checkbox" checked={ns.workingDays.includes(i + 1)} onChange={(e) => setNs({ ...ns, workingDays: e.target.checked ? [...ns.workingDays, i + 1] : ns.workingDays.filter((x) => x !== i + 1) })} />{d}</label>)}</fieldset>
          <button className="btn btn-primary">Create shift</button>
        </form></Card>
        <Card className="table-wrap !p-0"><table className="t"><thead><tr><th>Shift</th><th>Hours</th><th>Break</th><th>Grace</th><th>Days</th><th /></tr></thead><tbody>
          {shifts.map((s) => (<tr key={s._id}><td className="font-medium">{s.name}</td><td>{s.startTime} to {s.endTime}</td><td>{s.breakMinutes}m</td><td>{s.graceMinutes}m</td><td>{s.workingDays.map((d) => DAYS[d - 1]).join(', ')}</td>
            <td><button className="btn btn-danger !py-1" onClick={() => setConfirm({ title: `Delete ${s.name}?`, body: 'People on this shift move to the default shift.', action: 'Delete shift', danger: true, run: () => run(() => api(`/shifts/${s._id}`, { method: 'DELETE' }), 'Shift deleted') })}>Delete</button></td></tr>))}
        </tbody></table>{shifts.length === 0 && <Empty>No custom shifts yet. Everyone uses 09:00 to 18:00, Monday to Friday.</Empty>}</Card>
      </>)}
    </>
  );
}
