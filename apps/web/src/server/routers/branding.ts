import { z } from 'zod'
import * as core from '@zpay/core'
import { router, storeProcedure } from '../trpc'

const template = z.enum(['stripe', 'shopify', 'minimal'])

export const brandingRouter = router({
  presets: storeProcedure.query(() => core.THEME_PRESETS.map(preset => ({ key: preset.key, name: preset.name, template: preset.template, config: core.themeConfigSchema.parse(preset.config) }))),
  list: storeProcedure.query(async ({ ctx }) => (await core.listThemes(ctx.zctx)).map(core.serializeTheme)),
  get: storeProcedure.input(z.object({ id: z.string() })).query(async ({ input, ctx }) => core.serializeTheme(await core.getTheme(ctx.zctx, input.id))),
  create: storeProcedure.input(z.object({ name: z.string().max(80), template, presetKey: z.string().optional(), config: z.unknown().optional() })).mutation(async ({ input, ctx }) => core.serializeTheme(await core.createTheme(ctx.zctx, input))),
  update: storeProcedure.input(z.object({ id: z.string(), name: z.string().max(80).optional(), template: template.optional(), config: z.unknown().optional() })).mutation(async ({ input: { id, ...patch }, ctx }) => core.serializeTheme(await core.updateTheme(ctx.zctx, id, patch))),
  setDefault: storeProcedure.input(z.object({ id: z.string() })).mutation(({ input, ctx }) => core.setDefaultTheme(ctx.zctx, input.id).then(() => ({ ok: true }))),
  duplicate: storeProcedure.input(z.object({ id: z.string() })).mutation(async ({ input, ctx }) => core.serializeTheme(await core.duplicateTheme(ctx.zctx, input.id))),
  delete: storeProcedure.input(z.object({ id: z.string() })).mutation(({ input, ctx }) => core.deleteTheme(ctx.zctx, input.id).then(() => ({ ok: true }))),
})
