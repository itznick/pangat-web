/** One line under "Before you serve your first guest" (T-110): done of total, then what is left, required and optional apart, so the counts add up. */
export function goLiveSummary(steps: { required: boolean; status: string }[]): string {
  const total = steps.length
  const done = steps.filter((s) => s.status === "DONE").length
  const requiredLeft = steps.filter((s) => s.required && s.status !== "DONE").length
  const optionalLeft = steps.filter((s) => !s.required && s.status !== "DONE").length
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`
  const head = `${done} of ${plural(total, "step")} done.`
  if (requiredLeft === 0 && optionalLeft === 0) return head
  if (requiredLeft === 0) return `${head} All required steps are done; ${optionalLeft} optional left.`
  return `${head} ${plural(requiredLeft, "required step")} left${optionalLeft ? `, plus ${optionalLeft} optional` : ""}.`
}
