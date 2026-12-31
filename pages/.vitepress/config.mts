import { defineConfig } from "vitepress";

export default defineConfig({
  lang: "de-DE",
  title: "Gemeindeplanung",
  description: "Benutzerhandbuch für die Gemeindeplanung",
  themeConfig: {
    sidebar: [
      { text: "Übersicht", link: "/" },
      { text: "Konto und eigene Dienste", link: "/einstieg" },
      { text: "Kalender und Dienstplanung", link: "/planung" },
      { text: "Ressourcen", link: "/ressourcen" },
      { text: "Personen, Gruppen und Rechte", link: "/verwaltung" },
      { text: "Beiträge für Gruppen", link: "/kommunikation" },
      { text: "Wiki", link: "/wiki" },
      { text: "Begleitung und Kontaktanfragen", link: "/begleitung" },
      { text: "Newsletter", link: "/newsletter" },
      { text: "Routinen", link: "/routinen" },
      { text: "Benachrichtigungen", link: "/benachrichtigungen" },
      { text: "Angebote", link: "/angebote" },
      { text: "Anmeldungen", link: "/anmeldung" },
      { text: "Lieddatenbank", link: "/lieder" },
      { text: "Dokumente veröffentlichen", link: "/dokumente" },
      { text: "Abkündigungen", link: "/abkuendigungen" },
      { text: "Betrieb und Sicherung", link: "/betrieb" },
      { text: "Changelog", link: "/changelog" },
    ],
    outline: { label: "Auf dieser Seite" },
    sidebarMenuLabel: "Menü",
    returnToTopLabel: "Nach oben",
    darkModeSwitchLabel: "Darstellung",
    docFooter: { prev: "Zurück", next: "Weiter" },
  },
});
