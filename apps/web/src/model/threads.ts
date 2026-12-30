import type { Answer, OwnMessage } from '../../cloud/worker.ts'
import type { Comment, Message } from './schema.ts'

/** A guest's own comment. `status` is what the owner let them know, or `sent` until then. */
export type OwnComment = Comment & { status: Answer['state'] | 'sent' }

/** A guest's own comments on a design, with the replies on them. */
export function threads(design: string, messages: OwnMessage[]): OwnComment[] {
  const read = ({ body }: OwnMessage) => JSON.parse(body) as Pick<Message, 'text' | 'pin'>
  return messages
    .filter((m) => !m.comment)
    .map((message, i) => {
      const { text, pin } = read(message)
      const answer: Answer | null = message.answer && JSON.parse(message.answer)
      const status = answer?.state ?? 'sent'
      const own = messages.filter((m) => m.comment === message.id).map((m) => ({ by: 'guest' as const, text: read(m).text, at: m.at }))
      return {
        ...pin!,
        id: message.id,
        author: 'guest',
        design,
        number: i + 1,
        text,
        state: status === 'sent' ? 'open' : status === 'rejected' ? 'resolved' : status,
        status,
        replies: [...own, ...(answer?.replies ?? [])].sort((a, b) => a.at.localeCompare(b.at)),
        createdAt: message.at,
      }
    })
}

/** Where a guest's comment stands, in words for that guest. */
export function standing({ status, replies }: OwnComment, host: string) {
  if (status === 'sent') return `Sent, waiting for ${host}`
  if (status === 'done') return 'Done, have a look'
  if (status === 'resolved') return 'Closed'
  if (status === 'rejected') return 'Not planned'
  return replies.length > 0 && replies.at(-1)!.by !== 'guest' ? `${host} replied` : `${host} has read this`
}
