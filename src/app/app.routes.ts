import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/editor.page').then((m) => m.EditorPage), title: 'Alinear · alineate' },
  { path: 'editar/:id', loadComponent: () => import('./pages/editor.page').then((m) => m.EditorPage), title: 'Editar · alineate' },
  { path: 'jugadores', loadComponent: () => import('./pages/players.page').then((m) => m.PlayersPage), title: 'Jugadores · alineate' },
  { path: 'guardadas', loadComponent: () => import('./pages/saved.page').then((m) => m.SavedPage), title: 'Guardadas · alineate' },
  { path: 'empezar', loadComponent: () => import('./pages/onboarding.page').then((m) => m.OnboardingPage), title: 'Empezar · alineate' },
  { path: 'a/:id', loadComponent: () => import('./pages/view.page').then((m) => m.ViewPage), title: 'Alineación · alineate' },
  { path: '**', redirectTo: '' },
];
