import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ChatMessage, HistoryEntry } from '../api';
import { describeLeftBlank } from '../format';
import { useStudio } from '../state';

function Message({ message, entry, onPick }: { message: ChatMessage; entry?: HistoryEntry; onPick(text: string): void }) {
  const tries = message.suggestions ?? [];
  // The reply usually is the summary; show the history summary only when it says something the reply does not.
  const secondary = entry?.summary && !message.text.includes(entry.summary) ? entry.summary : null;
  return (
    <li className={`msg msg--${message.role}${message.error ? ' msg--error' : ''}`}>
      <p>{tries.length > 0 ? 'Demo mode — try one of these:' : message.text}</p>
      {tries.length > 0 && (
        <div className="chips">
          {tries.map((text) => (
            <button key={text} type="button" className="chip-btn" onClick={() => onPick(text)}>
              {text}
            </button>
          ))}
        </div>
      )}
      {entry && entry.diff.length > 0 && (
        <ul className="diff-lines">
          {entry.diff.map((line, i) => (
            <li key={`${i}:${line}`}>{line}</li>
          ))}
        </ul>
      )}
      {secondary && <p className="msg-summary">{secondary}</p>}
      {message.blanked && message.blanked.length > 0 && (
        <p className="msg-blanked">
          {describeLeftBlank(message.blanked)}
        </p>
      )}
    </li>
  );
}

/** A bottom sheet on phones (with a peek bar when collapsed), a side panel on wide screens. */
export function ChatPanel() {
  const { state, actions } = useStudio();
  const { chat, history } = state;
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLOListElement>(null);
  const open = chat.panel === 'open';
  const byChangeset = new Map(history.map((h) => [h.id, h]));

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [chat.messages, chat.busy, chat.pending, open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const message = text.trim();
    if (!message || chat.busy) return;
    if (await actions.sendChat(message)) setText('');
  }

  return (
    <aside className="chat" data-panel={chat.panel} aria-label="Assistant">
      {open && <div className="chat-scrim" onClick={() => actions.setChatPanel('peek')} />}
      <button type="button" className="chat-peek" onClick={() => actions.setChatPanel('open')}>
        {chat.busy ? 'Working…' : 'Ask the assistant to change your page'}
      </button>
      <div className="chat-body">
        <div className="chat-header">
          <h2>Assistant</h2>
          <button type="button" className="icon-btn chat-collapse" aria-label="Minimise assistant" onClick={() => actions.setChatPanel('peek')}>
            ⌄
          </button>
        </div>
        <ol ref={logRef} className="chat-log" role="log" aria-live="polite">
          {chat.messages.length === 0 && <li className="hint">Tell me what to change, like “we are closed Mondays now”.</li>}
          {chat.messages.map((m) => (
            <Message key={m.id} message={m} entry={m.changesetId ? byChangeset.get(m.changesetId) : undefined} onPick={setText} />
          ))}
          {chat.pending && (
            <li className="msg msg--user msg--pending">
              <p>{chat.pending}</p>
            </li>
          )}
        </ol>
        {chat.error && (
          <p className="error" role="alert">
            {chat.error}
          </p>
        )}
        {state.config.demoMode && (
          <p className="hint demo-hint">Demo mode: replays a few example requests. Add an API key for free text.</p>
        )}
        <form className="chat-form" onSubmit={submit}>
          <input
            ref={inputRef}
            type="text"
            aria-label="Message to the assistant"
            enterKeyHint="send"
            autoComplete="off"
            placeholder={chat.busy ? 'Working…' : 'e.g. we are closed Mondays now'}
            value={text}
            disabled={chat.busy}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" className="btn btn-primary" disabled={chat.busy || !text.trim()}>
            {chat.busy ? 'Working…' : 'Send'}
          </button>
        </form>
      </div>
    </aside>
  );
}
