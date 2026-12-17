import { KeyboardEvent, ReactNode, Ref, useLayoutEffect, useRef } from 'react';
import ArrowUpwardRounded from '@mui/icons-material/ArrowUpwardRounded';

import { Wrapper } from './styles';

const MAX_HEIGHT = 180;

export interface IProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder?: string;
  disabled?: boolean;
  // While sending: nothing can be typed or sent, but the box keeps its focus.
  // A focused box that gets disabled loses it without a blur event.
  busy?: boolean;
  // Off while what was typed can't be sent yet.
  canSend?: boolean;
  sendLabel: string;
  // 'enter' sends on Enter (Shift+Enter adds a line); 'mod-enter' needs
  // Cmd/Ctrl+Enter, for replies where Enter is a new line.
  submitOn?: 'enter' | 'mod-enter';
  hint?: ReactNode;
  inputRef?: Ref<HTMLTextAreaElement>;
  className?: string;
  onFocus?: () => void;
  onBlur?: () => void;
}

export const ChatComposer = ({
  value,
  onChange,
  onSubmit,
  placeholder,
  disabled,
  busy = false,
  canSend = true,
  sendLabel,
  submitOn = 'enter',
  hint,
  inputRef,
  className,
  onFocus,
  onBlur
}: IProps) => {
  const ownRef = useRef<HTMLTextAreaElement | null>(null);

  // Grows with the text, also when it's set from outside (a prefill, a send).
  useLayoutEffect(() => {
    const input = ownRef.current;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, MAX_HEIGHT)}px`;
  }, [value]);

  const setRef = (node: HTMLTextAreaElement | null) => {
    ownRef.current = node;
    if (typeof inputRef === 'function') inputRef(node);
    else if (inputRef) inputRef.current = node;
  };

  const ready = !disabled && !busy && canSend && !!value.trim();

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    const send =
      submitOn === 'enter' ? !event.shiftKey : event.metaKey || event.ctrlKey;
    if (!send) return;
    event.preventDefault();
    if (ready) onSubmit();
  };

  return (
    <Wrapper
      className={className}
      onSubmit={event => {
        event.preventDefault();
        if (ready) onSubmit();
      }}
    >
      <div className="chat-composer-box">
        <textarea
          ref={setRef}
          rows={1}
          placeholder={placeholder}
          value={value}
          disabled={disabled}
          readOnly={busy}
          onChange={event => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          onFocus={onFocus}
          onBlur={onBlur}
        />
        <button
          type="submit"
          className="chat-composer-send"
          aria-label={sendLabel}
          disabled={!ready}
          // Keeps the focus, and a phone's keyboard, in the text box.
          onMouseDown={event => event.preventDefault()}
        >
          <ArrowUpwardRounded />
        </button>
      </div>
      {hint && <p className="chat-composer-hint">{hint}</p>}
    </Wrapper>
  );
};
