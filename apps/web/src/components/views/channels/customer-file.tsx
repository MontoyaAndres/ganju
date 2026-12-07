import {
  ImageOutlined,
  InsertDriveFileOutlined,
  PictureAsPdfOutlined
} from '@mui/icons-material';

import { utils } from '@ganju/utils';

import { i18n } from '../../../lib';

import type { ChannelFileRecord } from '@ganju/utils';

// A file a customer sent: a preview for a photo, a link to open it, what the
// bot made of it, or why it didn't read it.
export const CustomerFile = ({
  file,
  href
}: {
  file: ChannelFileRecord;
  href: string;
}) => {
  const t = i18n.useT(i18n.copy.CHANNELS);
  const stored = !!file.key;
  const name =
    file.name ||
    t(
      file.kind === 'image'
        ? 'fileImage'
        : file.kind === 'pdf'
          ? 'filePdf'
          : 'fileOther'
    );
  const status = file.read
    ? file.summary
      ? null
      : t('fileReadEmpty')
    : file.tooLarge
      ? t('fileTooLarge')
      : file.unsupported
        ? t('fileUnsupported')
        : file.skipped
          ? t(stored ? 'fileSkipped' : 'fileNotDownloaded')
          : t('fileUnreadable');

  return (
    <div className="panel-customer-file">
      {/* A HEIC photo is one the bot reads but browsers don't show. */}
      {stored &&
        file.kind === 'image' &&
        utils.channelFileOpensInline(file.mimeType) && (
          <a
            className="panel-customer-file-preview"
            href={href}
            target="_blank"
            rel="noreferrer"
          >
            <img src={href} alt={name} loading="lazy" />
          </a>
        )}
      <div className="panel-customer-file-head">
        {file.kind === 'image' ? (
          <ImageOutlined />
        ) : file.kind === 'pdf' ? (
          <PictureAsPdfOutlined />
        ) : (
          <InsertDriveFileOutlined />
        )}
        {stored ? (
          <a href={href} target="_blank" rel="noreferrer">
            {name}
          </a>
        ) : (
          <span>{name}</span>
        )}
      </div>
      {file.summary && (
        <p className="panel-customer-file-summary">{file.summary}</p>
      )}
      {status && <span className="panel-customer-file-status">{status}</span>}
    </div>
  );
};
