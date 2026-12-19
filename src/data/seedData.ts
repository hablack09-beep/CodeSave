import type { Folder, Snippet } from '../types/snippet';

export const SEED_FOLDERS: Folder[] = [
  {
    id: 'f1000000-0000-4000-8000-000000000001',
    name: 'Python',
    extension: '.py',
    user_id: null,
    parent_id: null,
    created_at: '2026-11-10T09:00:00.000Z',
  },
  {
    id: 'f1000000-0000-4000-8000-000000000002',
    name: 'OpenJSCAD',
    extension: '.jscad',
    user_id: null,
    parent_id: null,
    created_at: '2026-11-10T09:05:00.000Z',
  },
  {
    id: 'f1000000-0000-4000-8000-000000000003',
    name: 'HTML',
    extension: '.html',
    user_id: null,
    parent_id: null,
    created_at: '2026-11-10T09:10:00.000Z',
  },
  {
    id: 'f1000000-0000-4000-8000-000000000004',
    name: 'C++',
    extension: '.cpp',
    user_id: null,
    parent_id: null,
    created_at: '2026-11-10T09:15:00.000Z',
  },
];

export const SEED_SNIPPETS: Snippet[] = [
  {
    id: 's1000000-0000-4000-8000-000000000001',
    title: 'Lectura i filtrat de CSV amb pathlib',
    description: 'Llegeix un fitxer CSV en format diccionari, filtra files actives i exporta el resum a JSON.',
    folder_id: 'f1000000-0000-4000-8000-000000000001',
    language: 'Python',
    author_username: 'CodeSave',
    user_id: null,
    is_public: true,
    created_at: '2026-12-08T14:20:00.000Z',
    code: `import csv
import json
from pathlib import Path


def filtrar_csv_a_json(ruta_entrada: str, ruta_sortida: str) -> int:
    """Filtra els registres actius d'un CSV i els desa com a JSON."""
    entrada = Path(ruta_entrada)
    sortida = Path(ruta_sortida)

    with entrada.open(mode="r", encoding="utf-8", newline="") as f:
        lector = csv.DictReader(f)
        actius = [
            fila for fila in lector
            if fila.get("estat", "").strip().lower() == "actiu"
        ]

    sortida.write_text(
        json.dumps(actius, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    return len(actius)


if __name__ == "__main__":
    total = filtrar_csv_a_json("dades.csv", "resum.json")
    print(f"Exportats {total} registres actius.")`,
  },
  {
    id: 's1000000-0000-4000-8000-000000000002',
    title: 'Temporitzador decorador de funcions',
    description: 'Decorador reutilitzable per mesurar el temps d’execució de qualsevol funció en mil·lisegons.',
    folder_id: 'f1000000-0000-4000-8000-000000000001',
    language: 'Python',
    author_username: 'CodeSave',
    user_id: null,
    is_public: true,
    created_at: '2026-12-05T11:10:00.000Z',
    code: `from functools import wraps
from time import perf_counter


def mesura_temps(func):
    @wraps(func)
    def wrapper(*args, **kwargs):
        inici = perf_counter()
        resultat = func(*args, **kwargs)
        ms = (perf_counter() - inici) * 1000
        print(f"[{func.__name__}] {ms:.2f} ms")
        return resultat
    return wrapper


@mesura_temps
def suma_quadrats(n: int) -> int:
    return sum(i * i for i in range(n))


print(suma_quadrats(250_000))`,
  },
  {
    id: 's1000000-0000-4000-8000-000000000003',
    title: 'Suport paramètric amb forats M4',
    description: 'Peça en L parametritzada per a impressió 3D amb OpenJSCAD v2 i cantonades arrodonides.',
    folder_id: 'f1000000-0000-4000-8000-000000000002',
    language: 'OpenJSCAD',
    author_username: 'CodeSave',
    user_id: null,
    is_public: true,
    created_at: '2026-12-11T16:45:00.000Z',
    code: `const jscad = require('@jscad/modeling');
const { roundedCuboid, cylinder } = jscad.primitives;
const { subtract, union } = jscad.booleans;
const { translate } = jscad.transforms;

function getParameterDefinitions() {
  return [
    { name: 'ample', type: 'number', initial: 50, caption: 'Amplada (mm)' },
    { name: 'gruix', type: 'number', initial: 6, caption: 'Gruix (mm)' },
    { name: 'radiForat', type: 'number', initial: 2.2, caption: 'Radi cargol M4' },
  ];
}

function main(params) {
  const { ample, gruix, radiForat } = params;
  const base = roundedCuboid({ size: [ample, 36, gruix], roundRadius: 1.2 });
  const paret = translate(
    [0, -18 + gruix / 2, 16 - gruix / 2],
    roundedCuboid({ size: [ample, gruix, 32], roundRadius: 1.2 })
  );

  const forat1 = translate([-16, 4, 0], cylinder({ radius: radiForat, height: gruix + 4 }));
  const forat2 = translate([16, 4, 0], cylinder({ radius: radiForat, height: gruix + 4 }));

  return subtract(union(base, paret), forat1, forat2);
}

module.exports = { main, getParameterDefinitions };`,
  },
  {
    id: 's1000000-0000-4000-8000-000000000004',
    title: 'Caixa ventilada amb tapa encaixada',
    description: 'Genera una carcassa buida amb ranures de ventilació laterals llesta per exportar a STL.',
    folder_id: 'f1000000-0000-4000-8000-000000000002',
    language: 'OpenJSCAD',
    author_username: 'CodeSave',
    user_id: null,
    is_public: true,
    created_at: '2026-12-03T10:00:00.000Z',
    code: `const jscad = require('@jscad/modeling');
const { cuboid, roundedCuboid } = jscad.primitives;
const { subtract } = jscad.booleans;
const { translate } = jscad.transforms;

function main() {
  const paret = 2.5;
  const exterior = roundedCuboid({ size: [72, 48, 28], roundRadius: 2 });
  const cavitat = translate(
    [0, 0, paret],
    cuboid({ size: [72 - paret * 2, 48 - paret * 2, 28] })
  );

  const ranures = [];
  for (let i = -2; i <= 2; i++) {
    ranures.push(
      translate([i * 9, 24, 2], cuboid({ size: [3, 8, 12] }))
    );
  }

  return subtract(exterior, cavitat, ...ranures);
}

module.exports = { main };`,
  },
  {
    id: 's1000000-0000-4000-8000-000000000005',
    title: 'Plantilla base HTML5 accessible',
    description: 'Estructura semàntica moderna amb metadades OpenGraph, idioma català i enllaç salt al contingut.',
    folder_id: 'f1000000-0000-4000-8000-000000000003',
    language: 'HTML',
    author_username: 'CodeSave',
    user_id: null,
    is_public: true,
    created_at: '2026-12-09T08:30:00.000Z',
    code: `<!doctype html>
<html lang="ca">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Nom del Projecte</title>
    <meta name="description" content="Descripció breu de la pàgina web." />
    <link rel="stylesheet" href="styles.css" />
  </head>
  <body>
    <a href="#contingut" class="skip-link">Salta al contingut</a>

    <header>
      <nav aria-label="Navegació principal">
        <a href="/">Inici</a>
        <a href="/projectes">Projectes</a>
        <a href="/contacte">Contacte</a>
      </nav>
    </header>

    <main id="contingut">
      <h1>Benvingut al projecte</h1>
      <p>Contingut principal estructurat amb HTML semàntic.</p>
    </main>

    <footer>
      <p>© 2026 Nom del Projecte</p>
    </footer>
  </body>
</html>`,
  },
  {
    id: 's1000000-0000-4000-8000-000000000006',
    title: 'Graella responsiva amb CSS Grid',
    description: 'Targetes adaptatives sense media queries gràcies a repeat(auto-fit, minmax(...)).',
    folder_id: 'f1000000-0000-4000-8000-000000000003',
    language: 'HTML',
    author_username: 'CodeSave',
    user_id: null,
    is_public: true,
    created_at: '2026-12-01T18:15:00.000Z',
    code: `<section class="graella" aria-label="Elements destacats">
  <article class="targeta">
    <h2>Primer element</h2>
    <p>S'adapta automàticament a l'amplada disponible.</p>
  </article>
  <article class="targeta">
    <h2>Segon element</h2>
    <p>Manté una separació uniforme entre columnes.</p>
  </article>
</section>

<style>
  .graella {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 1rem;
  }

  .targeta {
    background: #161b22;
    border: 1px solid #30363d;
    border-radius: 0.5rem;
    padding: 1.25rem;
    color: #e6edf3;
  }
</style>`,
  },
  {
    id: 's1000000-0000-4000-8000-000000000007',
    title: 'Lectura no bloquejant amb millis()',
    description: 'Patró d’Arduino / ESP32 per executar tasques periòdiques sense fer servir delay().',
    folder_id: 'f1000000-0000-4000-8000-000000000004',
    language: 'C++',
    author_username: 'CodeSave',
    user_id: null,
    is_public: true,
    created_at: '2026-12-12T12:05:00.000Z',
    code: `#include <Arduino.h>

constexpr uint8_t LED_PIN = 2;
constexpr unsigned long INTERVAL_MS = 500;

unsigned long ultimCanvi = 0;
bool estatLed = false;

void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
}

void loop() {
  const unsigned long ara = millis();

  if (ara - ultimCanvi >= INTERVAL_MS) {
    ultimCanvi = ara;
    estatLed = !estatLed;
    digitalWrite(LED_PIN, estatLed ? HIGH : LOW);
    Serial.println(estatLed ? "LED encès" : "LED apagat");
  }
}`,
  },
  {
    id: 's1000000-0000-4000-8000-000000000008',
    title: 'Filtre de mitjana mòbil en C++17',
    description: 'Suavitza lectures sorolloses de sensors analògics amb un buffer circular de mida fixa.',
    folder_id: 'f1000000-0000-4000-8000-000000000004',
    language: 'C++',
    author_username: 'CodeSave',
    user_id: null,
    is_public: true,
    created_at: '2026-12-06T17:40:00.000Z',
    code: `#include <array>
#include <cstddef>
#include <iostream>

template <size_t N>
class MitjanaMobil {
  std::array<double, N> mostres_{};
  size_t index_{0};
  size_t quantitat_{0};
  double suma_{0.0};

public:
  double afegeix(double valor) {
    if (quantitat_ == N) {
      suma_ -= mostres_[index_];
    } else {
      ++quantitat_;
    }

    mostres_[index_] = valor;
    suma_ += valor;
    index_ = (index_ + 1) % N;
    return suma_ / static_cast<double>(quantitat_);
  }
};

int main() {
  MitjanaMobil<4> filtre;
  for (double lectura : {10.0, 12.5, 11.0, 13.5, 12.0}) {
    std::cout << filtre.afegeix(lectura) << '\\n';
  }
  return 0;
}`,
  },
];
