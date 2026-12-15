// A speech bubble with a lightning-bolt zigzag, drawn in the same line style
// as the other channel icons.
export const Messenger = (props: React.SVGProps<SVGSVGElement>) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinejoin="round"
    strokeLinecap="round"
    aria-hidden="true"
    {...props}
  >
    <path d="M12 3C7 3 3 6.6 3 11.2c0 2.5 1.2 4.7 3.1 6.2V21l3.2-1.8c.9.2 1.8.3 2.7.3 5 0 9-3.6 9-8.2S17 3 12 3Z" />
    <path d="m7.5 13.5 3-3.2 2 2 3.5-3.3-3 3.2-2-2Z" fill="currentColor" />
  </svg>
);
