// secrets.example.h — Copia este archivo como secrets.h y rellénalo.
// secrets.h está en .gitignore: NUNCA subas credenciales al repositorio.
#pragma once

#define WIFI_SSID   "TU_WIFI"
#define WIFI_PASS   "TU_PASSWORD_WIFI"

// Proyecto Supabase de FutABLE. Ambos valores están en el repo de la web,
// en src/data/backend-settings.json ("url" y "publishableKey").
// La publishableKey es pública por diseño; aun así, déjala solo aquí.
#define SUPABASE_URL       "https://TU_PROYECTO.supabase.co"
#define SUPABASE_ANON_KEY  "TU_CLAVE_PUBLICA"

// Cuenta de la liga con la que la placa guarda los partidos
// (recomendado: una cuenta "Futbolín" solo para la placa).
#define DEVICE_EMAIL     "futbolin@ejemplo.com"
#define DEVICE_PASSWORD  "CONTRASEÑA_DE_ESA_CUENTA"

// Opcional: UUID de la liga si la cuenta pertenece a más de una.
// #define LEAGUE_ID "00000000-0000-0000-0000-000000000000"
