// ---- playing ----------------------------------------------------------------------------

async function play(ids, mode, row) {
  if (!speaker()) return toast('Kein Lautsprecher ausgewählt.', true);
  if (!ids.length) return;
  if (row) { row.classList.add('busy'); markCurrent(); }
  buzz();
  try {
    const r = await api('/api/play', {speaker: speaker(), ids, mode});
    const n = r.queued.length;
    if (mode === 'queue') toast(n > 1 ? `${n} Titel eingereiht` : 'Zur Warteschlange hinzugefügt');
    else if (mode === 'next') toast('Wird als Nächstes gespielt');
    else if (r.resumed) toast(`Setzt fort bei ${fmt(r.resumed)}`);
    else if (r.resume_later) toast(`Startet – springt zu ${fmt(r.resume_later)}, sobald der Titel bereit ist`);
    else toast(n > 1 ? `${n} Titel – Wiedergabe startet` : `Spielt in ${speaker()}`);
  } catch (e) { toast(e.message, true); }
  if (row) row.classList.remove('busy');
  loadLibrary();
  await refreshStatus();
  setTimeout(refreshStatus, 1500);
}

async function control(action, value, to) {
  if (!speaker()) return;
  try {
    const r = await api('/api/control', {speaker: speaker(), action, value, to, chapters: settings.chapterSkip !== false});
    if (r && r.chapter) {
      toast(`Kapitel: ${r.chapter}`);
      if (status) { status.position = r.start; statusAt = Date.now(); paint(); }
    }
  } catch (e) { toast(e.message, true); }
  setTimeout(refreshStatus, 400);
}
