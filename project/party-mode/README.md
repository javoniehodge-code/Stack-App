# Party Mode design references

Use these files with the [Stack functional spec](../../docs/stack-spec.md). The spec resolves conflicts between the prototypes and agreed behavior.

- [Mobile app prototype](design/Stack%20App%20-%20Party%20Mode.dc.html)
- [Current create/edit v4 handoff](create-flow-v4/README.md), [screenshots](create-flow-v4/screenshots/), and [repository integration notes](create-flow-v4/INTEGRATION.md). Use the [implementation plan](../../docs/create-flow-v4-plan.md) for current task order and unresolved decisions.
- [Queued Profile v2 handoff](profile-v2/README.md), [visual spec/screenshots](profile-v2/03-VISUAL-SPEC.md) and [repository reconciliation](profile-v2/INTEGRATION.md). Follow the [Profile v2 plan](../../docs/profile-v2-plan.md) after create-flow completion. The bundled living spec is reference only.
- [Earlier create/edit prototype](design/Create%20Flow%20Screen%20Party.dc.html), retained as history; its four-step editor is superseded by v4.
- [Desktop prototype](design/Stack%20Desktop%20-%20Party%20Mode.dc.html)
- [Screenshot references](screenshots/)
- [App icons and integration notes](icons/README.md)

The v4 files are Claude Design canvas sources, not standalone Next.js pages. Their HTML is reference material. The earlier host/desktop references still apply outside the changed create/edit scope.

To open the earlier interactive prototypes, run `python3 -m http.server` from this directory and open the files under `design/` on the local server. Keep the supplied runtime files alongside the HTML.
