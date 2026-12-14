import { searchTokens } from './satelliteSearch'

export function SearchMatch({ text, query }: { text: string; query: string }) {
  const terms = searchTokens(query).sort((left, right) => right.length - left.length)
  if (!terms.length) return text
  const parts = text.split(new RegExp(`(${terms.join('|')})`, 'gi'))
  return parts.map((part, index) => index % 2 === 0 ? part : <mark key={index}>{part}</mark>)
}
