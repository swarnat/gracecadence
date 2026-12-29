/** "Muster" becomes "M."; shortening twice changes nothing. */
export function initial(lastName: string) {
  const [first = ""] = lastName.trim();
  return first && `${first}.`;
}
