import { basename, extname } from 'node:path';

const OCTET_STREAM = 'application/octet-stream';

// Node has no file-type table. Every value has to be one the API accepts
// (`MIMETYPES` in utils), which a test checks.
export const MIME_BY_EXTENSION: Record<string, string> = {
  txt: 'text/plain',
  log: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
  csv: 'text/csv',
  html: 'text/html',
  htm: 'text/html',
  json: 'application/json',
  xml: 'application/xml',
  yaml: 'application/yaml',
  yml: 'application/yaml',
  toml: 'application/toml',
  sql: 'application/sql',
  graphql: 'application/graphql',
  js: 'application/javascript',
  mjs: 'application/javascript',
  ts: 'application/typescript',
  sh: 'application/x-sh',
  py: 'application/x-python-code',
  rb: 'application/x-ruby',
  pl: 'application/x-perl',
  php: 'application/x-httpd-php',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  mp4: 'video/mp4'
};

export const mimeTypeOf = (path: string): string =>
  MIME_BY_EXTENSION[extname(path).slice(1).toLowerCase()] ?? OCTET_STREAM;

/** Whether the contents are indexed, or only the title and description. */
export const isSearchable = (mimeType: string): boolean =>
  mimeType !== OCTET_STREAM && !/^(image|video)\//.test(mimeType);

const baseSlug = (name: string, unwanted: RegExp): string =>
  `resource://${name.toLowerCase().replace(unwanted, '-').replace(/^-|-$/g, '')}`;

/**
 * The file's URI, from its name: accents become their plain letter ("menú.pdf"
 * is menu.pdf) and letters of any script are kept.
 */
export const uriOf = (path: string): string =>
  baseSlug(
    basename(path)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .normalize('NFC'),
    /[^\p{L}\p{M}\p{N}.]+/gu
  );

/** The URI the dashboard gave the same file, which differs outside a-z. */
export const dashboardUriOf = (path: string): string =>
  baseSlug(basename(path), /[^a-z0-9.]+/g);

export const stemOf = (path: string): string =>
  basename(path).replace(/(?<=.)\.[^.]+$/, '');

// A title takes three characters, so "qa.md" keeps its extension.
export const titleOf = (path: string): string =>
  stemOf(path).trim().length >= 3 ? stemOf(path) : basename(path);
