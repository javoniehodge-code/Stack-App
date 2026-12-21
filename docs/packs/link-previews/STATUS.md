# Link previews: status

- Dec 21: built on branch claude/project-thread-meu9c2. Decisions (Javonie): site address from NEXT_PUBLIC_SITE_URL
  (https://www.tundra-app.com on production); lists open for anyone with the link whatever their visibility, so
  every list but Unsorted gets its own preview (noindex unless Public); "bucket" reads "list" (LIST · M OF N DONE, "{First}'s list", /lists/);
  Twemoji; the pack's wide cards replace the sharing pack's tall 9:16 profile and list previews. Profiles have no
  location field, so no bio means no second line. Code: lib/ogCards.tsx, lib/linkMeta.ts, the four opengraph-image
  routes. Test route /dev/link-preview/{card} (CARD_HARNESS=1), e2e/link-previews.e2e.mjs.
