# Prompt · Link previews

Read `link-previews-spec.md`, look at the pictures in `images/`, and open the pages in `reference-html/` at 1200 × 630. The app is now called Tundra.

Start from current `main` on a new branch. Before writing code:
1. Tell me if the Tundra logo pack (the `TundraLogo` and bookmark icon) is merged. If not, build that first.
2. Tell me what `metadataBase` / site address the app has today, and which env var you'll use. Don't pick a domain; ask me.
3. Tell me which emoji set you'll use in the images and show me a sample.

Build it in one pull request: the four `opengraph-image` routes (Stack, Profile, Bucket, Default), the metadata (titles, descriptions, siteName, Twitter card), and the layout title change to Tundra. Private Stacks and buckets must show the Default preview.

When done, send the four images from the Vercel preview next to `images/02`–`05`, screenshots of a Stack, profile and bucket link pasted into iMessage, and the checks list from the spec. Run the affected suites and send the Vercel preview link.
