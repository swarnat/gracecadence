/** Design-system guard for app styles. Tokens live in docs/design-system/tokens.css. */
export default {
  extends: ["stylelint-config-standard", "stylelint-config-recommended-vue"],
  plugins: ["stylelint-declaration-strict-value"],
  ignoreFiles: [
    "**/dist/**",
    "**/node_modules/**",
    "**/coverage/**",
    ".claude/worktrees/**",
  ],
  rules: {
    // Prettier owns formatting; BEM class names use "__" and "--".
    "rule-empty-line-before": null,
    "at-rule-empty-line-before": null,
    "declaration-empty-line-before": null,
    "selector-class-pattern": null,
    "media-feature-range-notation": null,
    "selector-not-notation": null,
    "no-descending-specificity": null,
    "declaration-no-important": true,
    "scale-unlimited/declaration-strict-value": [
      [
        "/color$/",
        "fill",
        "stroke",
        "font",
        "font-size",
        "gap",
        "/^padding/",
        "/^margin/",
      ],
      {
        ignoreValues: [
          "0",
          "auto",
          "inherit",
          "initial",
          "transparent",
          "currentColor",
          "currentcolor",
          "none",
          "unset",
        ],
        expandShorthand: true,
      },
    ],
  },
};
