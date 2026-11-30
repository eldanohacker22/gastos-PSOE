# Gastos del Gobierno en el exterior (dic 2022 – nov 2026)

Web estática que recopila, con fuente enlazada, partidas de cooperación internacional
y ayuda exterior aprobadas por el Gobierno de España en los últimos cuatro años
(Consejo de Ministros, AECID, FCAS, FONPRODE/FEDES, contribuciones a organismos
internacionales), incluidas las que citó Santiago Abascal en el debate del 26-11-2026
(Suchitoto, ganadería en El Salvador, carril bici de Dakar, jueces de Mozambique…).

Vistas: **por día** (con subtotal diario), **mayor importe** (ranking) y **línea total**
(gasto acumulado y totales por año, temática, país e instrumento). Filtros, búsqueda
y descarga en CSV.

> Es una recopilación, no el listado oficial exhaustivo. La relación completa de
> subvenciones está en la Base de Datos Nacional de Subvenciones (infosubvenciones.es)
> y en datos.aecid.es.

## Estructura

- `public/` – la web (HTML/CSS/JS sin dependencias). Es lo que se publica.
- `public/data/gastos.json` – datos ya unidos que carga la web.
- `data/raw/*.json` – partidas recopiladas por bloques (una por línea de fuente).
- `scripts/build_data.py` – une `data/raw/*.json`, limpia y elimina duplicados.

## Actualizar datos

```bash
python3 scripts/build_data.py
```

## Ver en local

```bash
python3 -m http.server -d public 8000
```

## Despliegue

Render (static site): publish path `public`, sin paso de compilación.
