# Design System — ASL FarmLink

## Brand Identity & Color Tokens

All colors are defined as semantic CSS variables in `frontend/src/app/globals.css` with full light and dark mode support:

| Token | Role | Light Mode Hex Reference |
| --- | --- | --- |
| `--primary` | Forest Green | `#166534` |
| `--secondary` | Green | `#16A34A` |
| `--accent` | Amber | `#F59E0B` |
| `--background` | Light Surface | `#F8FAF9` |
| `--foreground` | Dark Text | `#111827` |
| `--muted-foreground` | Secondary Text | `#64748B` |
| `--destructive` | Error | `#DC2626` |

## Typography

- **Primary Font:** `Inter` via `next/font/google` (`--font-inter`).

## Component Library

- **Primitives (`src/components/ui/`):** `Button`, `Input`, `Select`, `Dialog`, `DropdownMenu`, `StatusBadge`, `Skeleton`, `Card`, `ToastProvider`
- **Shared Composites (`src/components/shared/`):** `SearchInput`, `DatePicker`, `DataTable`, `EmptyState`, `ErrorState`, `ConfirmDialog`, `DashboardCard`, `Pagination`, `FilterBar`, `PageHeader`, `Breadcrumbs`, `PortalPlaceholder`
- **Layout (`src/components/layouts/`):** `AppShell` (collapsible sidebar, mobile drawer, top bar, theme switcher, notification & profile placeholders)
