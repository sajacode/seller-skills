# Seller Skills dla Claude Code: po polsku

**Skille, dzięki którym Claude pracuje jak doświadczony operator sklepu internetowego: zanim stracisz pieniądze, sprawdza realną marżę, rozmiar paczki, kartę produktu i feed hurtowni.**

Powstały na podstawie prawdziwych wpadek firmy sprzedającej na kilku marketplace'ach. To 74 opisane lekcje, zamienione w procedury, których Claude przestrzega, i przetestowane skrypty, które uruchamia. Działają z każdym marketplace'em (Allegro, Amazon, eBay, Kaufland, Etsy, Empik, ERLI…) i z własnym sklepem, przy dropshippingu i przy własnym magazynie, z VAT i bez.

Instrukcje skilli są po angielsku, żeby mogli z nich korzystać sprzedawcy z całego świata. Claude i tak odpowiada w języku użytkownika.

## Co jest w środku

| Skill | Kiedy Claude go używa |
|---|---|
| `true-margin` | pytasz, ile naprawdę zostaje, po ile wystawić albo czy promocja się opłaca |
| `parcel-fit` | przypisujesz metody dostawy albo etykieta została odrzucona (waga gabarytowa) |
| `catalog-match` | podpinasz produkty pod karty katalogowe albo wystawiasz masowo z XML |
| `supplier-feed` | podłączasz lub naprawiasz feed hurtowni (ceny, stany, netto/brutto) |
| `quiet-alerts` | budujesz powiadomienia albo jest ich za dużo; limity API i bany |
| `supplier-order` | za chwilę zamówisz lub opłacisz towar u dostawcy |
| `customer-replies` | klient pisze o zwrocie, reklamacji, uszkodzeniu lub opóźnieniu |
| `business-memory` | mówisz Claude'owi coś o firmie: zapamięta to na stałe |

## Instalacja

```
/plugin marketplace add sajacode/seller-skills
/plugin install seller-skills@seller-skills
```

Albo skopiuj wybrane foldery ze `skills/` do `~/.claude/skills/`. Skrypty wymagają Node.js 20+ i nie mają zależności.

Szczegóły i przykłady: [README.md](README.md). Lekcje: [docs/LESSONS.md](docs/LESSONS.md).
