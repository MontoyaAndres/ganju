import { css } from '@emotion/react';
import styled from '@emotion/styled';

import type { Theme } from '@emotion/react';

const buttonReset = (theme: Theme) => css`
  .MuiButtonBase-root.MuiButton-root {
    font-size: 14px;
    padding: 6px 14px;
    min-height: 0;
    border-radius: 8px;
    text-transform: none;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    width: auto;
    white-space: nowrap;

    .button-text {
      font-weight: 600;
    }

    & > svg {
      width: 18px;
      height: 18px;
    }
  }

  .MuiButtonBase-root.MuiButton-text,
  .MuiButtonBase-root.MuiButton-outlined {
    color: inherit;
  }

  .MuiButtonBase-root.MuiButton-outlined {
    border: 1px solid ${theme.colors.alto};
  }
`;

export const BroadcastsContent = styled.div`
  ${({ theme }) => css`
    display: flex;
    flex-direction: column;
    gap: 12px;
    font-size: ${theme.fonts.sm};
    color: ${theme.colors.bastille};

    ${buttonReset(theme)}

    .broadcasts-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
    }

    .broadcasts-hint {
      margin: 0;
      color: ${theme.colors.saltBox};
      font-size: ${theme.fonts.xs};
      line-height: 1.5;
    }

    .broadcasts-error {
      margin: 0;
      color: ${theme.colors.thunderbird};
      font-size: ${theme.fonts.xs};
    }

    .broadcasts-warning {
      margin: 0;
      padding: 8px 12px;
      border-radius: 8px;
      background: ${theme.colors.earlyDawn};
      color: ${theme.colors.romanCoffee};
      font-size: ${theme.fonts.xs};
    }

    .broadcasts-actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      flex-wrap: wrap;
    }

    .broadcasts-confirm {
      padding: 12px;
      border: 1px solid ${theme.colors.alto};
      border-radius: 8px;

      p {
        margin: 0 0 8px;
      }
    }

    .broadcast-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 12px;
      border: 1px solid ${theme.colors.alto};
      border-radius: 8px;
      flex-wrap: wrap;
    }

    .broadcast-row-text {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      flex: 1 1 260px;
    }

    .broadcast-row-name {
      font-weight: 600;
    }

    .broadcast-row-meta {
      color: ${theme.colors.saltBox};
      font-size: ${theme.fonts.xs};
    }

    .broadcast-row-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-wrap: wrap;
    }

    .broadcast-form {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .broadcast-section {
      margin: 8px 0 0;
      font-weight: 600;
    }

    .broadcast-checks {
      display: flex;
      flex-wrap: wrap;
      gap: 0 12px;
    }

    .broadcast-row-fields {
      display: flex;
      align-items: flex-start;
      gap: 8px;

      & > * {
        flex: 1 1 0;
        min-width: 0;
      }

      & > .MuiIconButton-root {
        flex: 0 0 auto;
        margin-top: 4px;
      }

      @media (max-width: 600px) {
        flex-direction: column;
        align-items: stretch;
      }
    }

    .broadcast-counts {
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;

      div {
        display: flex;
        justify-content: space-between;
        gap: 12px;
      }

      dt {
        color: ${theme.colors.saltBox};
      }

      dd {
        margin: 0;
        font-weight: 600;
      }
    }

    .broadcast-preview {
      margin: 0;
      padding: 10px 12px;
      border-radius: 8px;
      background: ${theme.colors.peppermint};
      white-space: pre-wrap;
    }

    .broadcast-cost {
      margin: 0;
      padding-left: 18px;
      color: ${theme.colors.saltBox};
      font-size: ${theme.fonts.xs};
    }

    .broadcast-recipients {
      width: 100%;
      border-collapse: collapse;
      font-size: ${theme.fonts.xs};

      td {
        padding: 6px 4px;
        border-bottom: 1px solid ${theme.colors.alto};
        vertical-align: top;
      }
    }
  `}
`;
