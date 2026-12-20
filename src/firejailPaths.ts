// Check path components, including pasted paths containing "." or "..".
export function inPrivateTemp(input: string): boolean {
  if (!input.trim().startsWith('/')) return false;
  const parts: string[] = [];
  for (const part of input.trim().split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return parts[0] === 'var' && parts[1] === 'tmp';
}
