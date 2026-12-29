/** Shown wherever controls are locked, so a control that does not respond is always explained. */
export function NoConnection() {
  return (
    <p className="notice" role="alert">
      No connection. You can read the list, but changes won't save.
    </p>
  );
}
