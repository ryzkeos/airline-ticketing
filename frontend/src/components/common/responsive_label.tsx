/** shows the long text on wide screens and the short text on small ones. give the parent an aria-label with the long text. */
export function ResponsiveLabel({ long, short }: { long: string; short: string }) {
  return (
    <>
      <span className="label_long">{long}</span>
      <span className="label_short" aria-hidden="true">
        {short}
      </span>
    </>
  );
}
