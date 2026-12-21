// Decife Public Beta v0.1 — Public Client Configuration (no private secrets)

export const CONFIG = {
  API_BASE: "https://api.decife.com",
  SUPABASE_URL: "https://pictaqrlvupsoggwgpky.supabase.co",
  SUPABASE_ANON_KEY:
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBpY3RhcXJsdnVwc29nZ3dncGt5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0NjU1NzUsImV4cCI6MjExMzA0MTU3NX0.8fRXM9e0X6lH50oG1DV6YiOyCSuaZfHMGoxWzXO1N1s",
  GOOGLE_OAUTH_CLIENT_ID:
    "568549877239-fcciv5n3i5h7qrc49o9rpbqfhdrr7e58.apps.googleusercontent.com",
  POSTHOG_KEY: "phc_AtYyZdDW334hbWzpwGSSgGRotqBLg6uwnvnsYukoLWMQ",
  POSTHOG_HOST: "https://eu.i.posthog.com",
  TURNSTILE_SITE_KEY: "0x4AAAAAAGz2eLPwg7W4YV07",
  GIS_HOSTS: ["decife.com", "www.decife.com", "localhost"],
  WEATHER_CITIES: {
    Helsinki: { lat: 60.1699, lon: 24.9384 },
    Espoo: { lat: 60.2055, lon: 24.6559 },
    Otaniemi: { lat: 60.1841, lon: 24.8301 },
    Vantaa: { lat: 60.2934, lon: 25.0378 },
  },
};
