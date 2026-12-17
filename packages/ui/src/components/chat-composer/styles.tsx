import { css } from '@emotion/react';
import styled from '@emotion/styled';

const ACCENT = '#5c6ac4';

export const Wrapper = styled.form`
  ${({ theme }) => css`
    width: 100%;

    .chat-composer-box {
      display: flex;
      align-items: flex-end;
      gap: 8px;
      padding: 8px 8px 8px 16px;
      border: 1px solid ${theme.colors.bastille}1f;
      border-radius: 24px;
      background: ${theme.colors.white};
      box-shadow: 0 4px 18px ${theme.colors.bastille}0f;
      transition:
        border-color 0.15s ease,
        box-shadow 0.15s ease;

      &:focus-within {
        border-color: ${ACCENT}80;
        box-shadow: 0 4px 22px ${ACCENT}26;
      }

      textarea {
        flex: 1;
        min-width: 0;
        min-height: 24px;
        max-height: 180px;
        padding: 7px 0;
        border: none;
        outline: none;
        resize: none;
        background: transparent;
        font: inherit;
        /* 16px keeps iOS from zooming in on focus. */
        font-size: 16px;
        line-height: 1.5;
        color: ${theme.colors.bastille};

        @media (min-width: ${theme.screens.md}) {
          font-size: ${theme.fonts.sm};
        }

        &::placeholder {
          color: ${theme.colors.bastille}66;
        }
      }
    }

    .chat-composer-send {
      flex-shrink: 0;
      width: 36px;
      height: 36px;
      border: none;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: ${theme.colors.bastille};
      color: ${theme.colors.white};
      cursor: pointer;
      transition:
        background 0.15s ease,
        transform 0.15s ease;

      svg {
        width: 20px;
        height: 20px;
      }

      &:hover:not(:disabled) {
        background: ${ACCENT};
        transform: scale(1.05);
      }

      &:disabled {
        background: ${theme.colors.bastille}1f;
        cursor: default;
      }
    }

    /* Keyboard hints; a phone has no such keys. */
    .chat-composer-hint {
      display: none;
      margin: 6px 0 0;
      font-size: 11px;
      color: ${theme.colors.bastille}66;
      text-align: center;

      @media (min-width: ${theme.screens.md}) {
        display: block;
      }
    }
  `}
`;
