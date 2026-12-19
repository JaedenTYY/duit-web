// Duit never messages anyone: reminders go out through the user's own share sheet, or are copied for them to paste.
export async function shareMessage(text: string, url: string): Promise<'shared' | 'copied' | 'cancelled'> {
  try {
    if (navigator.share) {
      await navigator.share({ text, url })
      return 'shared'
    }
    await navigator.clipboard.writeText(`${text} ${url}`)
    return 'copied'
  } catch {
    // Closing the share sheet is not an error.
    return 'cancelled'
  }
}

export function payReminder(debtor: string, creditor: string, amount: string, what: string): string {
  return `Hi ${debtor}, a quick reminder for ${what}: you owe ${creditor} ${amount}. The split is here:`
}

export function collectReminder(creditor: string, debtor: string, amount: string, what: string): string {
  return debtor === 'I'
    ? `Hi ${creditor}, for ${what} I still owe you ${amount}. Send me your payment details and I'll pay. The split is here:`
    : `Hi ${creditor}, for ${what} ${debtor} still owes you ${amount}, so remember to collect it. The split is here:`
}
