'use client'

import { useMemo, useState } from 'react'
import { Field } from '@/components/shared/form'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/trpc'

export type WebhookDraft = { url: string; description: string; events: string[] }

/** URL + description + event picker grouped by resource ("Select all invoice events"). */
export const WebhookForm = ({ value, onChange }: { value: WebhookDraft; onChange: (value: WebhookDraft) => void }) => {
  const types = api.developers.eventTypes.useQuery()
  const [filter, setFilter] = useState('')
  const groups = useMemo(() => {
    const map = new Map<string, Array<{ type: string; description: string }>>()
    for (const entry of types.data ?? []) {
      if (filter && !entry.type.includes(filter.toLowerCase())) continue
      const group = entry.type.split('.')[0]!
      map.set(group, [...(map.get(group) ?? []), entry])
    }
    return [...map]
  }, [types.data, filter])
  const all = value.events.includes('*')
  const toggle = (types: string[], on: boolean) => onChange({ ...value, events: on ? [...new Set([...value.events.filter(entry => entry !== '*'), ...types])] : value.events.filter(entry => !types.includes(entry)) })
  return (
    <div className="flex flex-col gap-4">
      <Field label="Endpoint URL" hint="HTTPS in production. Private and local addresses are blocked unless the server admin allows them.">
        <Input className="font-ui-mono" value={value.url} onChange={event => onChange({ ...value, url: event.target.value.trim() })} placeholder="https://example.com/webhooks/zpay" />
      </Field>
      <Field label="Description" optional>
        <Input value={value.description} onChange={event => onChange({ ...value, description: event.target.value })} placeholder="Fulfil orders" />
      </Field>
      <Field label="Events to send">
        <div className="flex flex-col gap-2">
          <label className="flex items-center gap-2 text-body font-semibold text-ink">
            <Checkbox checked={all} onCheckedChange={checked => onChange({ ...value, events: checked === true ? ['*'] : [] })} />
            All events (including future ones)
          </label>
          {!all && (
            <>
              <Input value={filter} onChange={event => setFilter(event.target.value)} placeholder="Filter events…" className="h-8" />
              <div className="flex max-h-[280px] flex-col gap-3 overflow-y-auto rounded-md bg-surface-subdued p-3">
                {groups.map(([group, entries]) => {
                  const names = entries.map(entry => entry.type)
                  const checked = names.every(name => value.events.includes(name))
                  return (
                    <div key={group} className="flex flex-col gap-1">
                      <label className="flex items-center gap-2 text-body font-semibold capitalize text-ink">
                        <Checkbox checked={checked ? true : names.some(name => value.events.includes(name)) ? 'indeterminate' : false} onCheckedChange={next => toggle(names, next === true)} />
                        {group.replace('_', ' ')}
                      </label>
                      {entries.map(entry => (
                        <label key={entry.type} className="ml-6 flex items-start gap-2 text-caption">
                          <Checkbox className="mt-0.5" checked={value.events.includes(entry.type)} onCheckedChange={next => toggle([entry.type], next === true)} />
                          <span>
                            <span className="block font-ui-mono text-ink">{entry.type}</span>
                            <span className="block text-subdued">{entry.description}</span>
                          </span>
                        </label>
                      ))}
                    </div>
                  )
                })}
              </div>
              <span className="text-caption text-subdued">{value.events.length} selected</span>
            </>
          )}
        </div>
      </Field>
    </div>
  )
}
