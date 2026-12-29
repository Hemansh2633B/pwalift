/** "4 yr 3 mo" style age label from months. Shared by client and server rules. */
export function ageLabelFromMonths(months: number): string {
  if (months < 1) return 'under 1 mo'
  const years = Math.floor(months / 12)
  const rest = months % 12
  if (years === 0) return `${months} mo`
  if (rest === 0) return `${years} yr`
  return `${years} yr ${rest} mo`
}
