import { css } from '@emotion/react';
import styled from '@emotion/styled';

interface IProps {
  panelWidth: number;
}

export const Wrapper = styled.div<IProps>`
  ${({ theme, panelWidth }) => css`
    display: flex;
    height: calc(100dvh - 60px - var(--plan-banner-h, 0px));
    position: relative;
    max-width: 1100px;
    margin: 0 auto;

    @media (min-width: ${theme.screens.xl}) {
      height: calc(100dvh - var(--plan-banner-h, 0px));
    }

    .channels-list {
      flex: 1;
      overflow-y: auto;
      padding: 20px;

      @media (min-width: ${theme.screens.md}) {
        padding: 24px 0;
      }

      &.has-selection {
        display: none;

        @media (min-width: ${theme.screens.md}) {
          display: block;
          padding-right: ${panelWidth - 80}px;
        }
      }

      .channels-header {
        display: flex;
        flex-direction: column;
        align-items: stretch;
        gap: 12px;
        margin-bottom: 20px;

        @media (min-width: ${theme.screens.md}) {
          flex-direction: row;
          align-items: flex-start;
          justify-content: space-between;
          gap: 24px;
        }

        .channels-header-text {
          flex: 1;
          min-width: 0;
          max-width: 640px;
        }

        /* On a phone: the two secondary buttons share a row and "Add
           channel" takes the next one, all full width. */
        .channels-header-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;

          > * {
            flex: 1 1 0;
            min-width: 0;
          }

          > *:last-child {
            flex-basis: 100%;
          }

          .MuiButtonBase-root.MuiButton-root {
            width: 100%;
            justify-content: center;
            white-space: normal;
          }

          @media (min-width: ${theme.screens.md}) {
            > *,
            > *:last-child {
              flex: 0 0 auto;
            }

            .MuiButtonBase-root.MuiButton-root {
              width: auto;
              white-space: nowrap;
            }
          }
        }

        .channels-title {
          font-size: ${theme.fonts['2xl']};
          color: ${theme.colors.bastille};
          font-weight: 700;
          margin: 0;
        }

        .channels-subtitle {
          font-size: ${theme.fonts.sm};
          color: ${theme.colors.bastille}99;
          margin: 6px 0 0 0;
          line-height: 1.4;
        }

        .MuiButtonBase-root {
          flex-shrink: 0;
          align-self: flex-start;
          white-space: nowrap;
          font-size: ${theme.fonts.sm};
          padding: 6px 14px;
          border-radius: 8px;
          text-transform: none;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          width: auto;

          .button-text {
            font-weight: 600;
          }

          & > svg {
            width: 18px;
            height: 18px;
          }
        }
      }

      .channels-empty-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
        padding: 56px 20px;
        text-align: center;

        & > svg {
          width: 48px;
          height: 48px;
          color: ${theme.colors.bastille}40;
        }

        h3 {
          font-size: ${theme.fonts.lg};
          color: ${theme.colors.bastille};
          margin: 0;
        }

        p {
          font-size: ${theme.fonts.sm};
          color: ${theme.colors.bastille}99;
          margin: 0 0 8px 0;
        }

        .MuiButtonBase-root {
          font-size: ${theme.fonts.sm};
          padding: 6px 16px;
          border-radius: 8px;
          text-transform: none;
          display: flex;
          align-items: center;
          gap: 4px;

          .button-text {
            font-weight: 600;
          }

          & > svg {
            width: 18px;
            height: 18px;
            color: inherit;
          }
        }
      }

      .channels-items {
        display: flex;
        flex-direction: column;
        gap: 8px;

        .channel-item {
          padding: 14px 16px;
          border-radius: 8px;
          border: 1px solid ${theme.colors.alto};
          cursor: pointer;
          transition:
            border-color 0.15s ease,
            background-color 0.15s ease;
          display: flex;
          align-items: center;
          gap: 12px;

          &:hover {
            border-color: ${theme.colors.bastille}40;
            background-color: ${theme.colors.bastille}05;
          }

          &.active {
            border-color: ${theme.colors.bastille}60;
            background-color: ${theme.colors.bastille}0A;
          }

          &.channel-item-skeleton {
            cursor: default;

            &:hover {
              border-color: ${theme.colors.alto};
              background-color: transparent;
            }
          }

          .channel-item-icon {
            width: 36px;
            height: 36px;
            border-radius: 8px;
            display: flex;
            align-items: center;
            justify-content: center;
            border: 1px solid ${theme.colors.alto};
            flex-shrink: 0;

            & > svg {
              width: 22px;
              height: 22px;
              color: ${theme.colors.bastille}CC;
            }
          }

          .channel-item-body {
            flex: 1;
            min-width: 0;

            .channel-item-title {
              font-size: ${theme.fonts.base};
              font-weight: 600;
              color: ${theme.colors.bastille};
              margin: 0;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
            }

            .channel-item-meta {
              font-size: ${theme.fonts.xs};
              color: ${theme.colors.saltBox};
              margin: 4px 0 0 0;
              display: flex;
              align-items: center;
              gap: 8px;
              flex-wrap: wrap;
            }
          }

          .channel-status-pill {
            font-size: ${theme.fonts.xs};
            font-weight: 600;
            padding: 2px 8px;
            border-radius: 10px;
            text-transform: uppercase;
            letter-spacing: 0.5px;

            &.is-active {
              color: ${theme.colors.salem};
              background-color: ${theme.colors.salem}18;
            }

            &.is-disabled {
              color: ${theme.colors.saltBox};
              background-color: ${theme.colors.bastille}10;
            }

            &.is-problem {
              color: ${theme.colors.thunderbird};
              background-color: ${theme.colors.thunderbird}14;
            }
          }
        }
      }
    }

    .channel-panel {
      position: fixed;
      top: 68px;
      right: 0;
      bottom: 0;
      width: 100%;
      background-color: ${theme.colors.white};
      z-index: 5;
      display: flex;
      flex-direction: column;
      overflow: hidden;

      @media (min-width: ${theme.screens.md}) {
        width: ${panelWidth}px;
        border-left: 1px solid ${theme.colors.alto};
        flex-shrink: 0;
      }

      @media (min-width: ${theme.screens.xl}) {
        top: 0;
      }

      /* On a phone an open chat takes the whole screen, over the navbar. */
      &.has-conversation {
        top: 0;
        z-index: 11;

        @media (min-width: ${theme.screens.md}) {
          top: 68px;
          z-index: 5;
        }

        @media (min-width: ${theme.screens.xl}) {
          top: 0;
        }
      }

      .panel-resize-handle {
        display: none;

        @media (min-width: ${theme.screens.md}) {
          display: block;
          position: absolute;
          top: 0;
          left: 0;
          width: 4px;
          height: 100%;
          cursor: col-resize;
          z-index: 10;

          &:hover {
            background-color: ${theme.colors.bastille}1A;
          }
        }
      }

      .panel-header {
        display: flex;
        align-items: center;
        padding: 14px 16px;
        border-bottom: 1px solid ${theme.colors.alto};
        gap: 8px;

        @media (min-width: ${theme.screens.md}) {
          border-top: 1px solid ${theme.colors.alto};
        }

        .panel-back-btn {
          display: flex;

          @media (min-width: ${theme.screens.md}) {
            display: none;
          }
        }

        .panel-back-inline {
          display: flex;
        }

        .panel-title {
          font-size: ${theme.fonts.lg};
          font-weight: 600;
          color: ${theme.colors.bastille};
          margin: 0;
          flex: 1;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .panel-actions {
          display: flex;
          align-items: center;
          gap: 4px;

          .chat-status-toggle {
            position: relative;
            color: ${theme.colors.bastille};
            transition: background-color 0.15s ease;

            &.is-me {
              color: ${theme.colors.salem};
            }

            &.is-nobody {
              color: ${theme.colors.thunderbird};
            }

            &.is-open {
              background-color: ${theme.colors.bastille}14;
            }

            .chat-status-dot {
              position: absolute;
              top: 6px;
              right: 6px;
              width: 8px;
              height: 8px;
              border-radius: 50%;
              background-color: ${theme.colors.thunderbird};
              box-shadow: 0 0 0 2px ${theme.colors.white};
            }
          }

          .panel-close-btn {
            display: none;

            @media (min-width: ${theme.screens.md}) {
              display: flex;
            }
          }
        }
      }

      .panel-tabs {
        display: flex;
        border-bottom: 1px solid ${theme.colors.alto};
        padding: 0 16px;
        gap: 4px;

        .panel-tab {
          background: none;
          border: none;
          padding: 12px 10px;
          font-size: ${theme.fonts.sm};
          font-weight: 500;
          color: ${theme.colors.saltBox};
          cursor: pointer;
          border-bottom: 2px solid transparent;
          transition:
            color 0.15s ease,
            border-color 0.15s ease;

          &:hover {
            color: ${theme.colors.bastille};
          }

          &.active {
            color: ${theme.colors.bastille};
            border-bottom-color: ${theme.colors.bastille};
            font-weight: 600;
          }
        }
      }

      .panel-content {
        flex: 1;
        overflow-y: auto;
        padding: 20px 16px;

        .panel-section {
          margin-bottom: 20px;
          display: flex;
          flex-direction: column;
          gap: 8px;

          > button {
            align-self: flex-start;
          }

          .panel-section-label {
            font-size: ${theme.fonts.sm};
            font-weight: 600;
            color: ${theme.colors.bastille};
            margin: 0;
            text-transform: uppercase;
            letter-spacing: 0.5px;
          }
        }

        .panel-bot-card {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 12px;
          border: 1px solid ${theme.colors.alto};
          border-radius: 8px;
          margin-bottom: 16px;

          .panel-bot-avatar {
            width: 44px;
            height: 44px;
            border-radius: 50%;
            background-color: ${theme.colors.bastille}10;
            display: flex;
            align-items: center;
            justify-content: center;

            & > svg {
              width: 26px;
              height: 26px;
              color: ${theme.colors.bastille}CC;
            }
          }

          .panel-bot-text {
            flex: 1;
            min-width: 0;

            .panel-bot-name {
              font-size: ${theme.fonts.base};
              font-weight: 600;
              color: ${theme.colors.bastille};
              margin: 0;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
            }

            .panel-bot-handle {
              font-size: ${theme.fonts.sm};
              color: ${theme.colors.saltBox};
              margin: 2px 0 0 0;
              font-family: monospace;
            }
          }
        }

        .meta-signup {
          border: 1px solid ${theme.colors.alto};
          border-radius: 12px;
          padding: 16px;
          display: flex;
          flex-direction: column;
          gap: 14px;

          .meta-signup-head {
            display: flex;
            gap: 12px;
            align-items: flex-start;
          }

          .meta-signup-icon {
            flex-shrink: 0;
            width: 36px;
            height: 36px;
            border-radius: 10px;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 22px;
            color: #1a8d4b;
            background-color: #25d36614;

            &.instagram {
              color: #c13584;
              background-color: #e1306c14;
            }

            &.messenger {
              color: #0866ff;
              background-color: #0866ff14;
            }
          }

          .meta-signup-title {
            font-size: ${theme.fonts.sm};
            font-weight: 600;
            color: ${theme.colors.bastille};
            margin: 0;
          }

          .meta-signup-text {
            font-size: ${theme.fonts.xs};
            color: ${theme.colors.saltBox};
            margin: 4px 0 0 0;
            line-height: 1.4;
          }

          .meta-signup-steps {
            margin: 0;
            padding: 0;
            list-style: none;
            counter-reset: step;
            display: flex;
            flex-direction: column;
            gap: 8px;

            li {
              counter-increment: step;
              display: flex;
              align-items: center;
              gap: 10px;
              font-size: ${theme.fonts.xs};
              color: ${theme.colors.bastille};
              line-height: 1.4;

              &::before {
                content: counter(step);
                flex-shrink: 0;
                width: 20px;
                height: 20px;
                border-radius: 50%;
                border: 1px solid ${theme.colors.alto};
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 11px;
                font-weight: 600;
              }
            }
          }

          .meta-signup-note {
            font-size: ${theme.fonts.xs};
            color: ${theme.colors.saltBox};
            margin: 0;
            line-height: 1.4;
          }
        }

        .channel-token {
          display: flex;
          flex-direction: column;
          gap: 8px;

          .panel-toggle-hint {
            font-size: ${theme.fonts.xs};
            color: ${theme.colors.saltBox};
            margin: 0;
            line-height: 1.4;
          }

          .channel-problem-fix {
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            gap: 8px;

            .MuiFormControl-root {
              width: 100%;
            }
          }
        }

        .meta-signup-toggle {
          align-self: flex-start;
          background: none;
          border: none;
          padding: 0;
          font: inherit;
          font-size: ${theme.fonts.xs};
          color: ${theme.colors.saltBox};
          text-decoration: underline;
          cursor: pointer;

          &:hover {
            color: ${theme.colors.bastille};
          }
        }

        .slack-requirements {
          border: 1px solid ${theme.colors.alto};
          border-radius: 8px;
          padding: 12px;
          margin-top: 12px;

          .slack-requirements-group + .slack-requirements-group {
            margin-top: 12px;
          }

          .slack-requirements-label {
            font-size: ${theme.fonts.xs};
            font-weight: 600;
            color: ${theme.colors.bastille};
            text-transform: uppercase;
            letter-spacing: 0.5px;
            margin: 0 0 6px 0;
          }

          .slack-scope-chips {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
          }

          .slack-scope-chip {
            font-family: monospace;
            font-size: ${theme.fonts.xs};
            background-color: ${theme.colors.bastille}0D;
            border: 1px solid ${theme.colors.alto};
            border-radius: 6px;
            padding: 2px 6px;
            color: ${theme.colors.bastille};
          }

          .slack-requirements-hint {
            font-size: ${theme.fonts.xs};
            color: ${theme.colors.saltBox};
            margin: 8px 0 0 0;
            line-height: 1.4;
          }
        }

        .panel-toggle-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 12px;
          border: 1px solid ${theme.colors.alto};
          border-radius: 8px;
          gap: 12px;

          .panel-toggle-label {
            font-size: ${theme.fonts.sm};
            font-weight: 600;
            color: ${theme.colors.bastille};
            margin: 0;
          }

          .panel-toggle-hint {
            font-size: ${theme.fonts.xs};
            color: ${theme.colors.saltBox};
            margin: 2px 0 0 0;
            line-height: 1.4;
          }
        }

        .panel-stats {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 8px;

          .panel-stat {
            border: 1px solid ${theme.colors.alto};
            border-radius: 8px;
            padding: 10px 12px;

            .panel-stat-label {
              font-size: ${theme.fonts.xs};
              color: ${theme.colors.saltBox};
              text-transform: uppercase;
              letter-spacing: 0.5px;
              margin: 0;
            }

            .panel-stat-value {
              font-size: ${theme.fonts.lg};
              font-weight: 700;
              color: ${theme.colors.bastille};
              margin: 4px 0 0 0;
            }
          }
        }

        .panel-edit-form {
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        .panel-platform-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 8px;

          .panel-platform-option {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 6px;
            padding: 14px;
            border: 1px solid ${theme.colors.alto};
            border-radius: 8px;
            background: none;
            cursor: pointer;
            color: ${theme.colors.bastille};
            transition: all 0.15s ease;

            & > svg {
              width: 24px;
              height: 24px;
            }

            .panel-platform-label {
              font-size: ${theme.fonts.sm};
              font-weight: 600;
            }

            .panel-platform-soon {
              font-size: ${theme.fonts.xs};
              color: ${theme.colors.saltBox};
            }

            &:not(:disabled):hover {
              border-color: ${theme.colors.bastille}60;
              background-color: ${theme.colors.bastille}05;
            }

            &.active {
              border-color: ${theme.colors.bastille};
              background-color: ${theme.colors.bastille}0A;
            }

            &:disabled {
              cursor: not-allowed;
              opacity: 0.55;
            }
          }
        }

        /* The panel's own buttons: compact, like the rest of the panel. */
        .panel-memory-header,
        .chat-status,
        .reply-box-actions,
        .handoff-alerts,
        .comment-reply,
        .meta-signup,
        .inbox-held,
        .channel-problem-fix {
          .MuiButtonBase-root.MuiButton-root {
            font-size: ${theme.fonts.sm};
            padding: 6px 14px;
            border-radius: 8px;
            min-height: 0;
            line-height: 1.5;
            white-space: nowrap;

            .button-text {
              font-weight: 600;
            }
          }
        }

        .inbox-actions {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: flex-end;
          gap: 8px;

          /* "Pasar a…" as tall as the buttons beside it. */
          .inbox-assign {
            min-width: 140px;
            width: auto;

            .MuiInputBase-root {
              font-size: ${theme.fonts.sm};
              border-radius: 8px;
            }

            .MuiSelect-select {
              padding-top: 6px;
              padding-bottom: 6px;
              min-height: 0;
            }

            .MuiInputLabel-root:not(.MuiInputLabel-shrink) {
              font-size: ${theme.fonts.sm};
              transform: translate(14px, 7px) scale(1);
            }
          }
        }

        .inbox-filters {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-bottom: 10px;

          .inbox-filter {
            border: 1px solid ${theme.colors.alto};
            background: ${theme.colors.white};
            color: ${theme.colors.bastille};
            border-radius: 16px;
            padding: 4px 12px;
            font-size: ${theme.fonts.sm};
            cursor: pointer;

            &.is-active {
              background: ${theme.colors.bastille};
              border-color: ${theme.colors.bastille};
              color: ${theme.colors.white};
            }

            .inbox-filter-count {
              opacity: 0.7;
              margin-left: 2px;
            }
          }
        }

        .inbox-search {
          margin-bottom: 10px;
        }

        .inbox-unread-dot {
          display: inline-block;
          width: 8px;
          height: 8px;
          border-radius: 50%;
          margin-right: 6px;
          vertical-align: middle;
          background-color: ${theme.colors.thunderbird};
        }

        .panel-conversation-item.is-unread .panel-conversation-title {
          font-weight: 700;
        }

        .inbox-more {
          display: flex;
          justify-content: center;
          margin-top: 10px;

          .MuiButtonBase-root.MuiButton-root {
            font-size: ${theme.fonts.sm};
            padding: 6px 14px;
            border-radius: 8px;
            min-height: 0;
          }
        }

        .inbox-held {
          position: sticky;
          bottom: 0;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 8px;
          padding: 12px 14px;
          border-radius: 10px;
          border: 1px solid ${theme.colors.alto};
          background: ${theme.colors.white};

          p {
            margin: 0;
            font-size: ${theme.fonts.sm};
            color: ${theme.colors.bastille};
            line-height: 1.4;
          }
        }

        .channel-problem {
          display: flex;
          flex-direction: column;
          gap: 6px;
          padding: 12px 14px;
          margin-bottom: 10px;
          border-radius: 10px;
          border: 1px solid ${theme.colors.thunderbird}40;
          background-color: ${theme.colors.thunderbird}0d;

          p {
            margin: 0;
            line-height: 1.4;
          }

          .channel-problem-title {
            font-size: ${theme.fonts.sm};
            font-weight: 600;
            color: ${theme.colors.thunderbird};
          }

          .channel-problem-text {
            font-size: ${theme.fonts.sm};
            color: ${theme.colors.bastille};
          }

          .channel-problem-detail {
            font-size: ${theme.fonts.xs};
            color: ${theme.colors.saltBox};
            overflow-wrap: anywhere;
          }

          .channel-problem-fix {
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            gap: 8px;
            margin-top: 4px;

            .MuiFormControl-root {
              width: 100%;
            }

            .MuiButtonBase-root.MuiButton-root {
              font-size: ${theme.fonts.sm};
              padding: 6px 14px;
              border-radius: 8px;
              min-height: 0;
            }
          }
        }

        .messenger-pages {
          display: flex;
          flex-direction: column;
          gap: 8px;
          align-items: flex-start;
        }

        .comment-reply {
          display: flex;
          flex-direction: column;
          gap: 12px;

          > .MuiButtonBase-root.MuiButton-root {
            align-self: flex-start;
          }
        }

        .handoff-alerts {
          display: flex;
          flex-direction: column;
          gap: 8px;
          margin-top: 4px;

          .handoff-alerts-template {
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            gap: 6px;
          }

          .handoff-alerts-hint {
            font-size: ${theme.fonts.xs};
            color: ${theme.colors.saltBox};
            margin: 0;
            line-height: 1.4;
          }
        }

        .meta-signup .MuiButtonBase-root.MuiButton-root {
          padding: 10px 14px;
        }

        .panel-edit-actions {
          display: flex;
          gap: 8px;

          .MuiButtonBase-root {
            font-size: ${theme.fonts.sm};
            padding: 6px 16px;
            border-radius: 6px;
          }
        }

        .panel-conversation-list {
          display: flex;
          flex-direction: column;
          gap: 8px;

          .panel-conversation-item {
            border: 1px solid ${theme.colors.alto};
            border-radius: 8px;
            padding: 12px;
            cursor: pointer;
            transition:
              border-color 0.15s ease,
              background-color 0.15s ease;

            &:hover {
              border-color: ${theme.colors.bastille}40;
              background-color: ${theme.colors.bastille}05;
            }

            .panel-conversation-row {
              display: flex;
              align-items: center;
              justify-content: space-between;
              gap: 8px;

              .panel-conversation-title {
                font-size: ${theme.fonts.base};
                font-weight: 600;
                color: ${theme.colors.bastille};
                margin: 0;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
                flex: 1;
              }

              .panel-conversation-scope {
                font-size: ${theme.fonts.xs};
                font-weight: 600;
                color: ${theme.colors.saltBox};
                background-color: ${theme.colors.bastille}08;
                padding: 2px 8px;
                border-radius: 10px;
                text-transform: uppercase;
                letter-spacing: 0.5px;
                flex-shrink: 0;
              }
            }

            .panel-conversation-scope.is-person {
              color: ${theme.colors.bastille};
              background-color: ${theme.colors.bastille}1A;
            }

            .panel-conversation-preview {
              font-size: ${theme.fonts.sm};
              color: ${theme.colors.bastille};
              margin: 6px 0 0 0;
              overflow: hidden;
              text-overflow: ellipsis;
              display: -webkit-box;
              -webkit-line-clamp: 2;
              -webkit-box-orient: vertical;
              line-height: 1.4;
            }

            .panel-conversation-meta {
              font-size: ${theme.fonts.xs};
              color: ${theme.colors.saltBox};
              margin: 6px 0 0 0;
              display: flex;
              gap: 12px;
            }
          }
        }

        .panel-empty {
          font-size: ${theme.fonts.sm};
          color: ${theme.colors.saltBox};
          text-align: center;
          padding: 32px 20px;
          margin: 0;
        }

        .panel-messages-thread {
          display: flex;
          flex-direction: column;
          gap: 10px;

          /* Who's answering and "Assign", in reach while scrolling. */
          .thread-status {
            position: sticky;
            top: -20px;
            margin-top: -20px;
            padding-top: 20px;
            padding-bottom: 2px;
            background-color: ${theme.colors.white};
            z-index: 2;

            > .chat-status {
              animation: chat-status-in 0.22s ease-out;
              transform-origin: top center;
            }

            @keyframes chat-status-in {
              from {
                opacity: 0;
                transform: translateY(-10px) scale(0.98);
              }
              to {
                opacity: 1;
                transform: none;
              }
            }

            @media (prefers-reduced-motion: reduce) {
              > .chat-status {
                animation: none;
              }
            }
          }

          /* The keyboard is up: the chat gets the little room there is. */
          &.is-typing .thread-status {
            display: none;

            @media (min-width: ${theme.screens.md}) {
              display: block;
            }
          }

          .chat-status {
            display: flex;
            flex-direction: column;
            gap: 12px;
            padding: 12px 14px;
            border: 1px solid ${theme.colors.alto};
            border-radius: 14px;
            background-color: ${theme.colors.white};
            box-shadow: 0 4px 16px ${theme.colors.bastille}0f;

            .chat-status-holder {
              display: flex;
              align-items: center;
              gap: 12px;
            }

            .chat-status-icon {
              flex-shrink: 0;
              width: 36px;
              height: 36px;
              border-radius: 50%;
              display: inline-flex;
              align-items: center;
              justify-content: center;
              color: ${theme.colors.bastille};
              background-color: ${theme.colors.bastille}0f;
            }

            &.is-me .chat-status-icon {
              color: ${theme.colors.salem};
              background-color: ${theme.colors.salem}18;
            }

            &.is-nobody .chat-status-icon {
              color: ${theme.colors.thunderbird};
              background-color: ${theme.colors.thunderbird}14;
            }

            .chat-status-text {
              flex: 1;
              min-width: 0;
              display: flex;
              flex-direction: column;
              gap: 2px;
            }

            .chat-status-title {
              font-size: ${theme.fonts.sm};
              font-weight: 600;
              color: ${theme.colors.bastille};
              margin: 0;
              line-height: 1.35;
            }

            .chat-status-hint {
              font-size: ${theme.fonts.xs};
              color: ${theme.colors.saltBox};
              margin: 0;
              line-height: 1.4;
            }

            /* On a phone the buttons share the row evenly. */
            .inbox-actions {
              justify-content: flex-start;

              > * {
                flex: 1 1 auto;
              }

              .MuiButtonBase-root.MuiButton-root {
                width: 100%;
              }

              @media (min-width: ${theme.screens.md}) {
                > * {
                  flex: 0 0 auto;
                }

                .MuiButtonBase-root.MuiButton-root {
                  width: auto;
                }
              }
            }

            .chat-status-promotions {
              display: flex;
              align-items: center;
              gap: 10px;
              margin: 0 -14px -12px;
              padding: 4px 4px 4px 14px;
              border-top: 1px solid ${theme.colors.alto};
              border-radius: 0 0 14px 14px;
              background-color: ${theme.colors.bastille}05;

              > svg {
                flex-shrink: 0;
                color: ${theme.colors.saltBox};
              }

              > p {
                flex: 1;
                min-width: 0;
                margin: 0;
                font-size: ${theme.fonts.sm};
                color: ${theme.colors.bastille};
                line-height: 1.35;
              }

              > .MuiSwitch-root {
                flex-shrink: 0;
              }
            }

            &.is-loading {
              gap: 12px;
            }
          }

          .thread-skeleton {
            display: flex;
            flex-direction: column;
            gap: 10px;

            .panel-message-bubble {
              display: flex;
              flex-direction: column;
              gap: 6px;
            }
          }

          .reply-box {
            display: flex;
            flex-direction: column;
            gap: 10px;
            padding: 12px 0 20px 0;
            /* Always in reach while scrolling the thread. */
            position: sticky;
            bottom: -20px;
            margin-bottom: -20px;
            background-color: ${theme.colors.white};
            z-index: 1;
          }

          .reply-box-actions {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
          }

          .reply-box-hint {
            font-size: ${theme.fonts.xs};
            color: ${theme.colors.saltBox};
            margin: 0;
            line-height: 1.4;
          }

          .reply-box-hint.is-below {
            margin-top: -4px;
            text-align: center;
          }

          .reply-box-preview {
            font-size: ${theme.fonts.sm};
            color: ${theme.colors.bastille};
            white-space: pre-wrap;
            margin: 0;
            padding: 10px 12px;
            border-radius: 8px;
            background-color: ${theme.colors.bastille}0D;
          }

          .panel-memory {
            padding: 10px 12px;
            border: 1px solid ${theme.colors.alto};
            border-radius: 8px;

            .panel-memory-header {
              display: flex;
              align-items: center;
              justify-content: space-between;
              gap: 8px;
              margin-bottom: 6px;

              .panel-section-label {
                font-size: ${theme.fonts.xs};
                font-weight: 600;
                color: ${theme.colors.bastille};
                margin: 0;
                text-transform: uppercase;
                letter-spacing: 0.5px;
              }
            }

            .panel-memory-facts {
              margin: 0;
              display: grid;
              gap: 4px;

              > div {
                display: grid;
                grid-template-columns: minmax(80px, 30%) 1fr;
                gap: 8px;
                font-size: ${theme.fonts.sm};
              }

              dt {
                color: ${theme.colors.saltBox};
                text-transform: capitalize;
              }

              dd {
                margin: 0;
                color: ${theme.colors.bastille};
                overflow-wrap: anywhere;
              }
            }
          }

          .panel-message-bubble {
            padding: 10px 12px;
            border-radius: 10px;
            border: 1px solid ${theme.colors.alto};
            max-width: 92%;

            &.is-user {
              align-self: flex-start;
              background-color: ${theme.colors.bastille}05;
            }

            &.is-assistant {
              align-self: flex-end;
              background-color: ${theme.colors.white};
            }

            .panel-message-meta {
              font-size: ${theme.fonts.xs};
              color: ${theme.colors.saltBox};
              margin-bottom: 4px;
              display: flex;
              align-items: center;
              gap: 8px;
              text-transform: uppercase;
              letter-spacing: 0.5px;
              font-weight: 600;
            }

            .panel-message-tag {
              display: inline-flex;
              align-items: center;
              gap: 3px;
              padding: 1px 6px;
              border: 1px solid ${theme.colors.alto};
              border-radius: 999px;
              text-transform: none;
              letter-spacing: 0;
            }

            .panel-message-linked {
              display: flex;
              align-items: center;
              gap: 5px;
              text-transform: none;
              letter-spacing: 0;
            }

            .panel-message-linked-avatar {
              width: 20px;
              height: 20px;
              border-radius: 50%;
              object-fit: cover;
              flex-shrink: 0;

              &.is-fallback {
                display: flex;
                align-items: center;
                justify-content: center;
                background-color: ${theme.colors.bastille}15;
                color: ${theme.colors.bastille}CC;
                font-size: 9px;
                font-weight: 700;
              }
            }

            .panel-message-content {
              font-size: ${theme.fonts.sm};
              color: ${theme.colors.bastille};
              margin: 0;
              white-space: pre-wrap;
              word-break: break-word;
              line-height: 1.5;
            }

            .panel-customer-file {
              display: flex;
              flex-direction: column;
              gap: 6px;
              margin-top: 8px;
              padding: 8px 10px;
              border: 1px solid ${theme.colors.alto};
              border-radius: 8px;
              background-color: ${theme.colors.white};

              .panel-customer-file-preview {
                display: block;
                max-width: 240px;

                img {
                  display: block;
                  max-width: 100%;
                  max-height: 240px;
                  border-radius: 6px;
                  object-fit: contain;
                }
              }

              .panel-customer-file-head {
                display: flex;
                align-items: center;
                gap: 8px;
                font-size: ${theme.fonts.sm};
                color: ${theme.colors.bastille};
                min-width: 0;

                & > svg {
                  width: 18px;
                  height: 18px;
                  flex-shrink: 0;
                  color: ${theme.colors.bastille}CC;
                }

                a {
                  font-weight: 600;
                  color: inherit;
                  white-space: nowrap;
                  overflow: hidden;
                  text-overflow: ellipsis;
                }
              }

              .panel-customer-file-status {
                font-size: ${theme.fonts.xs};
                color: ${theme.colors.saltBox};
              }

              .panel-customer-file-summary {
                margin: 0;
                font-size: ${theme.fonts.sm};
                color: ${theme.colors.bastille};
                line-height: 1.5;
              }
            }

            .panel-message-attachments {
              display: flex;
              flex-direction: column;
              gap: 6px;
              margin-top: 8px;

              .panel-attachment {
                display: flex;
                align-items: center;
                gap: 10px;
                width: 100%;
                padding: 8px 10px;
                border: 1px solid ${theme.colors.alto};
                border-radius: 8px;
                background-color: ${theme.colors.white};
                cursor: pointer;
                text-align: left;
                transition:
                  border-color 0.15s ease,
                  background-color 0.15s ease;

                &:hover {
                  border-color: ${theme.colors.bastille}60;
                  background-color: ${theme.colors.bastille}05;
                }

                .panel-attachment-icon {
                  width: 32px;
                  height: 32px;
                  border-radius: 6px;
                  display: flex;
                  align-items: center;
                  justify-content: center;
                  background-color: ${theme.colors.bastille}10;
                  flex-shrink: 0;

                  & > svg {
                    width: 18px;
                    height: 18px;
                    color: ${theme.colors.bastille}CC;
                  }
                }

                .panel-attachment-text {
                  flex: 1;
                  min-width: 0;
                  display: flex;
                  flex-direction: column;
                  gap: 2px;

                  .panel-attachment-title {
                    font-size: ${theme.fonts.sm};
                    font-weight: 600;
                    color: ${theme.colors.bastille};
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                  }

                  .panel-attachment-mime {
                    font-size: ${theme.fonts.xs};
                    color: ${theme.colors.saltBox};
                    font-family: monospace;
                  }
                }

                .panel-attachment-open {
                  width: 16px;
                  height: 16px;
                  color: ${theme.colors.saltBox};
                  flex-shrink: 0;
                }
              }
            }

            .panel-message-sources {
              display: flex;
              flex-direction: column;
              gap: 6px;
              margin-top: 8px;
              padding-top: 8px;
              border-top: 1px dashed ${theme.colors.alto};

              .panel-message-sources-label {
                font-size: ${theme.fonts.xs};
                font-weight: 600;
                text-transform: uppercase;
                letter-spacing: 0.04em;
                color: ${theme.colors.saltBox};
                margin: 0;
              }

              .panel-source-pills {
                display: flex;
                flex-wrap: wrap;
                gap: 6px;
              }

              .panel-source-pill {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                max-width: 240px;
                padding: 4px 10px 4px 4px;
                border: 1px solid ${theme.colors.alto};
                border-radius: 999px;
                background-color: ${theme.colors.white};
                text-decoration: none;
                color: ${theme.colors.bastille};
                font-size: ${theme.fonts.xs};
                line-height: 1.2;
                cursor: pointer;
                transition:
                  border-color 0.15s ease,
                  background-color 0.15s ease;

                &:hover {
                  border-color: ${theme.colors.bastille}80;
                  background-color: ${theme.colors.bastille}08;
                }

                .panel-source-pill-number {
                  display: inline-flex;
                  align-items: center;
                  justify-content: center;
                  min-width: 20px;
                  height: 20px;
                  padding: 0 6px;
                  border-radius: 999px;
                  background-color: ${theme.colors.bastille};
                  color: ${theme.colors.white};
                  font-size: 11px;
                  font-weight: 600;
                  flex-shrink: 0;
                }

                .panel-source-pill-icon {
                  display: inline-flex;
                  align-items: center;
                  justify-content: center;
                  flex-shrink: 0;

                  & > svg {
                    width: 12px;
                    height: 12px;
                    color: ${theme.colors.saltBox};
                  }
                }

                .panel-source-pill-label {
                  font-size: ${theme.fonts.xs};
                  font-weight: 500;
                  white-space: nowrap;
                  overflow: hidden;
                  text-overflow: ellipsis;
                  min-width: 0;
                }
              }
            }

            .panel-message-stats {
              font-size: ${theme.fonts.xs};
              color: ${theme.colors.saltBox};
              margin: 6px 0 0 0;
              display: flex;
              gap: 10px;
            }

            .panel-message-usages {
              margin-top: 8px;
              border-top: 1px dashed ${theme.colors.alto};
              padding-top: 6px;

              .panel-usage-row {
                display: flex;
                flex-direction: column;
                gap: 2px;
                padding: 2px 0;
              }

              .panel-usage-error {
                font-size: ${theme.fonts.xs};
                color: ${theme.colors.red};
                margin: 2px 0 0 22px;
                line-height: 1.4;
                white-space: pre-wrap;
                word-break: break-word;
              }

              .panel-usage-item {
                display: flex;
                align-items: center;
                gap: 6px;
                font-size: ${theme.fonts.xs};
                color: ${theme.colors.bastille}AA;
                padding: 2px 0;

                .panel-usage-kind {
                  font-weight: 600;
                  text-transform: uppercase;
                  letter-spacing: 0.5px;
                  color: ${theme.colors.saltBox};
                }

                .panel-usage-name {
                  font-family: monospace;
                  color: ${theme.colors.bastille};
                }

                .panel-usage-latency {
                  margin-left: auto;
                  color: ${theme.colors.saltBox};
                }

                &.has-error {
                  color: ${theme.colors.red};
                }

                &.is-clickable {
                  cursor: pointer;
                  border-radius: 4px;
                  padding: 2px 4px;
                  margin: 0 -4px;
                  transition: background-color 0.15s ease;

                  &:hover {
                    background-color: ${theme.colors.bastille}08;
                  }
                }
              }
            }
          }
        }

        .panel-danger-zone {
          margin-top: 24px;
          padding-top: 16px;
          border-top: 1px solid ${theme.colors.alto};

          .panel-danger-label {
            font-size: ${theme.fonts.xs};
            font-weight: 700;
            color: ${theme.colors.red};
            margin: 0 0 10px 0;
            text-transform: uppercase;
            letter-spacing: 0.6px;
          }

          .MuiButtonBase-root {
            font-size: ${theme.fonts.sm};
            font-weight: 600;
            text-transform: none;
            padding: 8px 16px;
            border-radius: 8px;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            color: ${theme.colors.red};
            border: 1px solid ${theme.colors.red}40;
            background-color: ${theme.colors.red}08;
            transition:
              background-color 0.15s ease,
              border-color 0.15s ease,
              color 0.15s ease;

            & > svg {
              width: 18px;
              height: 18px;
            }

            &:hover {
              background-color: ${theme.colors.red};
              border-color: ${theme.colors.red};
              color: ${theme.colors.white};
            }
          }
        }
      }
    }
  `}
`;

export const UsageModalOverlay = styled.div`
  ${({ theme }) => css`
    position: fixed;
    inset: 0;
    background-color: ${theme.colors.bastille}55;
    z-index: 100;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;

    .usage-modal {
      background-color: ${theme.colors.white};
      border-radius: 12px;
      width: 100%;
      max-width: 640px;
      max-height: 80dvh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-shadow: 0 20px 60px ${theme.colors.bastille}33;
    }

    .usage-modal-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 18px;
      border-bottom: 1px solid ${theme.colors.alto};

      .usage-modal-header-text {
        flex: 1;
        min-width: 0;
      }

      .usage-modal-kind {
        font-size: ${theme.fonts.xs};
        font-weight: 700;
        color: ${theme.colors.saltBox};
        text-transform: uppercase;
        letter-spacing: 0.6px;
        margin: 0 0 4px 0;
      }

      .usage-modal-title {
        font-size: ${theme.fonts.lg};
        font-weight: 700;
        color: ${theme.colors.bastille};
        margin: 0;
        word-break: break-word;
      }

      .usage-modal-meta {
        font-size: ${theme.fonts.xs};
        color: ${theme.colors.saltBox};
        margin: 4px 0 0 0;
      }
    }

    .usage-modal-footer {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      padding: 12px 18px;
      border-top: 1px solid ${theme.colors.alto};
      background-color: ${theme.colors.bastille}04;

      .MuiButtonBase-root {
        font-size: ${theme.fonts.sm};
        font-weight: 600;
        text-transform: none;
        padding: 6px 14px;
        border-radius: 8px;
        display: inline-flex;
        align-items: center;
        gap: 6px;

        & > svg {
          width: 16px;
          height: 16px;
        }
      }
    }

    .usage-modal-body {
      flex: 1;
      overflow-y: auto;
      padding: 16px 18px;
      display: flex;
      flex-direction: column;
      gap: 14px;

      .usage-modal-section {
        .usage-modal-label {
          font-size: ${theme.fonts.xs};
          font-weight: 700;
          color: ${theme.colors.bastille};
          text-transform: uppercase;
          letter-spacing: 0.6px;
          margin: 0 0 6px 0;
        }

        .usage-modal-meta {
          font-size: ${theme.fonts.sm};
          color: ${theme.colors.bastille}CC;
          margin: 0;
        }
      }
    }
  `}
`;
