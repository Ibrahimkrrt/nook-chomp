import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Alert, AppShell, Button, Card, CardHead, Chip, Confetti, Empty, IconButton, Input, Mascot, Progress,
  Segmented, Speech, api, rise, say, spring, stagger, store, useFlash, usePoll, useToast,
} from '@nook/kit';
import {
  ClipboardPaste, Download, Film, FolderOpen, Link2, Music, RefreshCw, Sparkles, TriangleAlert, Utensils,
} from '@nook/kit/icons';
import persona from './persona.json';

const chomp = api('/api/chomp');
const QUALITIES = {
  mp4: [['best', 'Best'], ['1080', '1080p'], ['720', '720p'], ['480', '480p'], ['360', '360p']],
  mp3: [['320', '320k'], ['256', '256k'], ['192', '192k'], ['128', '128k']],
};
const BUSY = ['starting', 'downloading', 'processing', 'updating'];

const prettySize = (n) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
function ago(t) {
  const s = Date.now() / 1000 - t;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

/** Server status → mascot mood + what Chomp says. Lines are picked once per run, so they don't flicker. */
function useScene(s, offline) {
  const key = offline ? 'offline' : s ? `${s.status}|${s.seq}|${s.fmt}` : 'boot';
  return useMemo(() => {
    if (offline) return { mood: 'sleep', text: say(persona, 'offline') };
    if (!s) return { mood: 'idle', text: say(persona, 'hello') };
    switch (s.status) {
      case 'starting': return { mood: 'thinking', text: say(persona, 'starting') };
      case 'downloading': return { mood: 'working', text: say(persona, 'downloading') };
      case 'processing': return { mood: 'working', text: say(persona, s.fmt === 'mp3' ? 'processing_mp3' : 'processing_mp4') };
      case 'done': return { mood: 'happy', text: say(persona, 'done'), celebrate: true };
      case 'error': return { mood: 'error', text: say(persona, 'error') };
      case 'updating': return { mood: 'thinking', text: say(persona, 'updating') };
      case 'updated': return { mood: 'happy', text: say(persona, 'updated') };
      default: return { mood: 'idle', text: say(persona, 'hello') };
    }
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}

function Stage({ status, offline, reaction, onPoke }) {
  const scene = useScene(status, offline);
  const view = reaction || scene;
  const busy = status && BUSY.includes(status.status);
  const showBar = status && ['starting', 'downloading', 'processing', 'done'].includes(status.status);
  const pct = status?.status === 'starting' ? null : status?.percent ?? 0;
  const sub = status?.status === 'error' ? status.message
    : status?.status === 'updated' ? status.message
    : busy || status?.status === 'done' ? status?.title || undefined : undefined;

  return (
    <Card tone="accent" className="ch-stage" animate>
      <div className="ch-stage-row">
        <div className="ch-mascot">
          <Mascot def={persona.mascot} mood={view.mood} size={150} vt="mascot-chomp" onPoke={onPoke} label="Chomp, the tape muncher" />
          {scene.celebrate && !reaction && <Confetti key={status.seq} />}
        </div>
        <div className="ch-talk">
          <Speech text={view.text} sub={reaction ? undefined : sub} />
          <AnimatePresence>
            {showBar && (
              <motion.div className="ch-meter" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={spring.smooth}>
                <div className="ch-meter-top">
                  <span className="nk-faint">
                    {status.status === 'processing' ? 'finishing' : status.status === 'done' ? 'saved' : status.part > 1 ? `part ${status.part}` : 'downloading'}
                  </span>
                  <b className="nk-mono">{pct == null ? '…' : `${Math.round(pct)}%`}</b>
                </div>
                <Progress value={status.status === 'processing' ? null : pct ?? undefined} cells={28} label="Download progress" />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </Card>
  );
}

function Recent({ files, remote }) {
  return (
    <Card animate>
      <CardHead eyebrow="Recent snacks" title="Your downloads" />
      {files.length === 0 ? (
        <Empty art={<Utensils size={28} className="nk-faint" />} title="Nothing eaten yet">Downloads show up here, newest first.</Empty>
      ) : (
        <motion.ul className="ch-files" initial="hidden" animate="show" variants={stagger(0.04)}>
          {files.map((f) => {
            const Icon = f.kind === 'audio' ? Music : Film;
            return (
              <motion.li key={f.name} variants={rise} layout>
                <span className="ch-file-ico" data-kind={f.kind}><Icon aria-hidden="true" /></span>
                <div className="ch-file-meta">
                  <b title={f.name}>{f.name.replace(/\.[^.]+$/, '')}</b>
                  <small>{f.name.split('.').pop().toUpperCase()} · {prettySize(f.size)} · {ago(f.time)}</small>
                </div>
                <IconButton icon={Download} label={remote ? 'Save to this device' : 'Download again'} size="sm" variant="ghost"
                  href={chomp.url(`/file?name=${encodeURIComponent(f.name)}`)} download />
              </motion.li>
            );
          })}
        </motion.ul>
      )}
    </Card>
  );
}

export default function Chomp() {
  const toast = useToast();
  const [status, setStatus] = useState(null);
  const [offline, setOffline] = useState(false);
  const [files, setFiles] = useState([]);
  const [url, setUrl] = useState('');
  const [fmt, setFmt] = useState(() => (store.get('chomp.fmt') === 'mp3' ? 'mp3' : 'mp4'));
  const [quality, setQuality] = useState(() => ({ mp4: store.get('chomp.q.mp4', 'best'), mp3: store.get('chomp.q.mp3', '192') }));
  const [reaction, flash] = useFlash(2600);
  const lastDone = useRef(undefined); // undefined = no poll yet
  const inputRef = useRef(null);

  const loadRecent = () => chomp.get('/recent').then((d) => setFiles(d.files)).catch(() => {});
  useEffect(() => { loadRecent(); }, []);

  usePoll(async () => {
    try {
      const s = await chomp.get('/status');
      setOffline(false);
      setStatus(s);
      // a run finished since we last looked → refresh the list (not on the very first poll)
      if (s.status === 'done' && lastDone.current !== s.seq) {
        if (lastDone.current !== undefined) loadRecent();
        lastDone.current = s.seq;
      } else if (lastDone.current === undefined) {
        lastDone.current = null;
      }
    } catch {
      setOffline(true);
    }
  }, 600);

  const busy = status && BUSY.includes(status.status);
  const pick = (f) => { setFmt(f); store.set('chomp.fmt', f); };
  const pickQuality = (q) => { setQuality((x) => ({ ...x, [fmt]: q })); store.set(`chomp.q.${fmt}`, q); };

  const feed = async (e) => {
    e?.preventDefault();
    const link = url.trim();
    if (!link) { flash({ mood: 'sad', text: say(persona, 'empty_link') }); inputRef.current?.focus(); return; }
    if (!/^https?:\/\/\S+$/.test(link)) { flash({ mood: 'surprised', text: say(persona, 'bad_link') }); return; }
    try {
      await chomp.post('/download', { url: link, fmt, quality: quality[fmt] });
      setUrl('');
    } catch (err) {
      toast({ tone: 'danger', title: err.message });
    }
  };
  const paste = async () => {
    try { setUrl((await navigator.clipboard.readText()).trim()); }
    catch { flash({ mood: 'thinking', text: say(persona, 'no_clipboard') }); }
  };
  const update = () => chomp.post('/update').catch((err) => toast({ tone: 'danger', title: err.message }));
  const openFolder = () => chomp.post('/open').catch((err) => toast({ tone: 'danger', title: err.message }));

  return (
    <AppShell
      persona={persona}
      width={720}
      actions={
        <>
          {status && !status.remote && <IconButton icon={FolderOpen} label="Open the Chomp folder" size="sm" variant="ghost" onClick={openFolder} />}
          <IconButton icon={RefreshCw} label="Update yt-dlp" size="sm" variant="ghost" onClick={update} disabled={busy} />
        </>
      }
    >
      <Stage status={status} offline={offline} reaction={reaction} onPoke={() => flash({ mood: 'surprised', text: say(persona, 'poke') })} />

      {status && !status.ready && (
        <Alert icon={TriangleAlert} tone="danger">yt-dlp is missing. Run <code className="nk-code">~/dev/pixel/chomp/bin/setup.sh</code>, then refresh.</Alert>
      )}
      {status?.ready && !status.ffmpeg && (
        <Alert icon={TriangleAlert}>ffmpeg is missing (needed for MP3 and for joining video + sound): <code className="nk-code">sudo apt install ffmpeg</code></Alert>
      )}

      <Card as="form" onSubmit={feed} animate className="ch-feed">
        <div className="ch-link">
          <Input
            ref={inputRef} icon={Link2} type="url" inputMode="url" placeholder="Paste a YouTube link…" aria-label="Video link"
            autoComplete="off" spellCheck={false} value={url} onChange={(e) => setUrl(e.target.value)}
          />
          <Button icon={ClipboardPaste} onClick={paste}>Paste</Button>
        </div>

        <div className="ch-options">
          <Segmented
            label="Format" value={fmt} onChange={pick}
            options={[{ value: 'mp4', label: 'Video · MP4', icon: Film }, { value: 'mp3', label: 'Audio · MP3', icon: Music }]}
          />
          <div className="nk-chips" role="group" aria-label="Quality">
            {QUALITIES[fmt].map(([v, label]) => (
              <Chip key={v} pressed={quality[fmt] === v} onClick={() => pickQuality(v)}>{label}</Chip>
            ))}
          </div>
        </div>

        <Button type="submit" variant="primary" size="lg" block icon={busy ? undefined : Sparkles} loading={busy} disabled={offline || !status?.ready}>
          {busy ? 'Chomping…' : 'Feed Chomp'}
        </Button>

        <AnimatePresence>
          {status?.status === 'done' && status.remote && (
            <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <Button icon={Download} block href={chomp.url('/file')} download>Save it to this phone</Button>
            </motion.div>
          )}
        </AnimatePresence>
      </Card>

      <Recent files={files} remote={status?.remote} />
    </AppShell>
  );
}
