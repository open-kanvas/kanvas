/** Group placement with candidate annotations pending owner resolution. Shared by canonical annotations, discovery and dispatch.
 * destructive:false below is not certified accurate: official MCP means only
 * additive updates; lifecycle/settings/revocations are non-additive. See
 * docs/architecture/mcp-operation-effects.md. Do not silently change policy.
 * Read-only operations always belong to operate, including access/archive reads.
 * Archive/restore are reversible but intentionally grouped with permanent removal.
 */
export type OperationTool = 'kanvas_operate' | 'kanvas_delete' | 'kanvas_share';
const removal = new Set([
 'kanvas.archive.create','kanvas.archive.restore','kanvas.archive.delete',
 'kanvas.asset.delete','kanvas.dataset.delete','kanvas.account.templates.delete',
 'kanvas.board.message.delete','kanvas.guidance.library.delete','kanvas.guidance.suggestions.delete',
 'kanvas.pin.remove','kanvas.monitor.stream.revoke',
]);
const access = new Set([
 'kanvas.session.public.access','kanvas.share.create','kanvas.share.revoke',
 'kanvas.member.add','kanvas.member.remove','kanvas.group.access.set','kanvas.group.member.set',
 'kanvas.invite.create','kanvas.invite.send','kanvas.invite.revoke','kanvas.invite.accept',
 'kanvas.session.key.create','kanvas.session.key.revoke','kanvas.decision.policy.grant',
 'kanvas.agents.revoke','kanvas.browser.auth.revoke','kanvas.app.auth.revoke','kanvas.pairing.revoke',
 'kanvas.board.post','kanvas.board.message.edit','kanvas.board.preferences.update',
 'kanvas.guidance.suggestions.save','kanvas.monitor.stream.create',
]);
const reversibleRemoval = new Set(['kanvas.archive.create','kanvas.archive.restore']);
// Potential external effects, including renderer-triggered URL loads and owned push.
// Ownership constrains authorization, not the meaning of openWorldHint.
const external = new Set([
 'kanvas.link.open','kanvas.monitoring.start','kanvas.monitoring.update',
 'kanvas.icons.search','kanvas.fonts.list','kanvas.display.snapshot','kanvas.notifications.send',
 'kanvas.publish','kanvas.display.edit','kanvas.view.patch','kanvas.display.navigate',
 'kanvas.pin.recall','kanvas.presentation.cue','kanvas.presentation.navigate',
 'kanvas.account.templates.publish','kanvas.display.pip.update','kanvas.video.control',
 'kanvas.window.present','kanvas.device.present','kanvas.connection.redirect',
 'kanvas.session.start','kanvas.screen.control','kanvas.autoplay.control',
 'kanvas.decision.create','kanvas.decision.checkpoint',
 // Navigation/appearance/control updates may reveal or reload supplied remote resources.
 'kanvas.map.camera','kanvas.navigation.control','kanvas.displays.sync','kanvas.settings.update',
 'kanvas.preferences.update','kanvas.window.overview','kanvas.window.viewport',
 'kanvas.catalog.show','kanvas.help.show','kanvas.checklist.show','kanvas.flashcards.show',
 'kanvas.procedure.control','kanvas.signage.update','kanvas.menu.update','kanvas.seat.map.update',
 'kanvas.kanban.update','kanvas.display.update','kanvas.live.push',
]);
export function operationPolicy(definition: {name:string;readOnly?:boolean;openWorld?:boolean}) {
 const readOnly=definition.readOnly??false;
 const tool:OperationTool=readOnly?'kanvas_operate':removal.has(definition.name)?'kanvas_delete':access.has(definition.name)?'kanvas_share':'kanvas_operate';
 return {tool,destructive:tool==='kanvas_delete'&&!reversibleRemoval.has(definition.name),openWorld:Boolean(definition.openWorld)||tool==='kanvas_share'||external.has(definition.name)};
}
