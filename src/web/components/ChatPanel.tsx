import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ChatMessage, HistoryEntry } from '../api';
import { useStudio } from '../state';

/** The mock provider's no-match reply lists example prompts in quotes: offer them as chips. */
function suggestions(text: string): string[] {
  return /^Demo mode\b.*\btry:/.test(text) ? [...text.matchAll(/"([^"]+)"/g)].map((m) => m[1]!) : [];
}

function Message({ message, entry, onPick }: { message: ChatMessage; entry?: HistoryEntry; onPick(text: string): void }) {
  const tries = suggestions(message.text);
  const secondary = entry && entry.summary !== message.text ? entry.summary : null;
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
          {entry.diff.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {secondary && <p className="msg-summary">{secondary}</p>}
      {message.blanked && message.blanked.length > 0 && (
        <p className="msg-blanked">
          Left blank for you to fill in: {message.blanked.map((b) => b.where).join(', ')}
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
  }, [chat.messages, chat.busy, open]);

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
        </ol>
        {chat.error && (
          <p className="error" role="alert">
            {chat.error}
          </p>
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
