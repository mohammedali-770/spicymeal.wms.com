'use strict';
// A pretend mail host for the email tests: it answers the few IMAP and SMTP calls src/mail.js makes,
// keeping the mail in memory. All addresses are made up (example.com / example.test).
const MailComposer = require('nodemailer/lib/mail-composer');

function fakeHost({ password = 'secret' } = {}) {
  const folders = {
    INBOX: { special: '\\Inbox', msgs: [] }, Drafts: { special: '\\Drafts', msgs: [] }, Sent: { special: '\\Sent', msgs: [] },
    Trash: { special: '\\Trash', msgs: [] }, Suppliers: { special: null, msgs: [] },
  };
  let nextUid = 1;
  const sent = [], log = [];
  const put = (folder, source, meta, flags = []) => {
    const m = { uid: nextUid++, source: Buffer.from(source), flags: new Set(flags), ...meta };
    folders[folder].msgs.push(m);
    return m;
  };
  async function deliver(folder, msg, flags) {
    const source = await new MailComposer(msg).compile().build();
    const list = (v) => (v ? (Array.isArray(v) ? v : [v]).map((x) => (typeof x === 'string' ? (x.match(/^(.*?)\s*<([^>]+)>$/) ? { name: x.match(/^(.*?)\s*<([^>]+)>$/)[1], address: x.match(/^(.*?)\s*<([^>]+)>$/)[2] } : { name: '', address: x }) : x)) : []);
    return put(folder, source, { envelope: { subject: msg.subject, from: list(msg.from), to: list(msg.to), date: msg.date || new Date() } }, flags);
  }
  const range = (r) => String(r).split(',').map(Number);
  const authFail = () => Object.assign(new Error('Invalid credentials'), { authenticationFailed: true });

  const imap = (cfg) => {
    let open = null;
    return {
      cfg,
      async connect() { log.push(['imap', cfg.host]); if (cfg.auth.pass !== password) throw authFail(); },
      async logout() {},
      async list() { return Object.entries(folders).map(([path, f]) => ({ path, name: path, specialUse: f.special, flags: new Set(), status: { messages: f.msgs.length, unseen: f.msgs.filter((m) => !m.flags.has('\\Seen')).length } })); },
      async getMailboxLock(path) { if (!folders[path]) throw new Error('no such folder'); open = folders[path]; return { release() { open = null; } }; },
      async search(q) {
        let ms = open.msgs;
        if (q.seen === false) ms = ms.filter((m) => !m.flags.has('\\Seen'));
        if (q.or) {
          const term = q.or[0].subject.toLowerCase();
          ms = ms.filter((m) => m.source.toString().toLowerCase().includes(term));
        }
        return ms.map((m) => m.uid);
      },
      async *fetch(r) {
        const want = new Set(range(r));
        for (const m of open.msgs) if (want.has(m.uid)) yield { uid: m.uid, envelope: m.envelope, flags: m.flags, internalDate: m.envelope.date, size: m.source.length, bodyStructure: { childNodes: [] } };
      },
      async fetchOne(uid) { const m = open.msgs.find((x) => x.uid === Number(uid)); return m ? { uid: m.uid, source: m.source, flags: m.flags, size: m.source.length } : false; },
      async messageFlagsAdd(r, flags) { for (const m of open.msgs) if (range(r).includes(m.uid)) flags.forEach((f) => m.flags.add(f)); return true; },
      async messageFlagsRemove(r, flags) { for (const m of open.msgs) if (range(r).includes(m.uid)) flags.forEach((f) => m.flags.delete(f)); return true; },
      async messageMove(r, to) { const ids = range(r); folders[to].msgs.push(...open.msgs.filter((m) => ids.includes(m.uid))); open.msgs = open.msgs.filter((m) => !ids.includes(m.uid)); for (const f of Object.values(folders)) if (f === open) f.msgs = open.msgs; return true; },
      async messageDelete(r) { const ids = range(r); for (const f of Object.values(folders)) if (f === open) f.msgs = f.msgs.filter((m) => !ids.includes(m.uid)); open.msgs = open.msgs.filter((m) => !ids.includes(m.uid)); return true; },
      async append(path, source, flags) { const m = put(path, source, { envelope: { subject: '(appended)', from: [], to: [], date: new Date() } }, flags); return { uid: m.uid }; },
    };
  };
  const smtp = (cfg) => ({
    async verify() { if (cfg.auth.pass !== password) throw Object.assign(new Error('535 Authentication failed'), { responseCode: 535 }); return true; },
    async sendMail(msg) { if (cfg.auth.pass !== password) throw new Error('535 Authentication failed'); sent.push(msg); return { messageId: msg.messageId }; },
    close() {},
  });
  return { folders, sent, log, deliver, drivers: { imap, smtp, lookup: async () => [{ address: '203.0.113.10', family: 4 }] } };
}
module.exports = { fakeHost };
