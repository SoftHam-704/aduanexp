---
name: aduanexp-design
description: Use this skill to generate well-branded interfaces and assets for AduanExp (customs export ERP, pt-BR), for production or throwaway prototypes/mocks. Contains design guidelines, color/type tokens, fonts, logo assets and React UI components.
user-invocable: true
---

Read README.md in this skill, then explore the other files (tokens/, components/, guidelines/, assets/).

When creating visual artifacts (mocks, slides, prototypes), copy assets out and produce static HTML that links styles.css so the real tokens apply. For production code, import styles.css and compose the components in components/.

Core rules to honor: deep navy-petroleum surfaces; emerald primary, blue/cyan info, orange alert; IBM Plex Sans + Mono; 11px dense base; the dot-matrix map glowing behind frosted glass as the signature; pt-BR executive copy with no emoji; dark theme default with a light theme via [data-theme="light"].

If invoked without guidance, ask what to build, ask a few questions, and act as an expert AduanExp designer outputting HTML artifacts or production code.
