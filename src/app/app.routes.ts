import { Routes } from '@angular/router';
import { authGuard } from './core/auth.guard';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./pages/login.page').then((m) => m.LoginPage), title: 'Entrar · alineate' },
  { path: 'unirse/:code', loadComponent: () => import('./pages/join.page').then((m) => m.JoinPage), title: 'Únete al equipo · alineate' },
  { path: 'a/:id', loadComponent: () => import('./pages/view.page').then((m) => m.ViewPage), title: 'Alineación · alineate' },
  {
    path: '',
    canActivate: [authGuard],
    children: [
      { path: '', loadComponent: () => import('./pages/team.page').then((m) => m.TeamPage), title: 'Mi equipo · alineate' },
      { path: 'equipo/:id', loadComponent: () => import('./pages/team.page').then((m) => m.TeamPage), title: 'Mi equipo · alineate' },
      { path: 'equipo/:squadId/alineacion/:lineupId', loadComponent: () => import('./pages/editor.page').then((m) => m.EditorPage), title: 'Alineación · alineate' },
      { path: 'partidos', loadComponent: () => import('./pages/matches.page').then((m) => m.MatchesPage), title: 'Partidos · alineate' },
      { path: 'partido/:id', loadComponent: () => import('./pages/editor.page').then((m) => m.EditorPage), title: 'Partido · alineate' },
      { path: 'editar/:id', redirectTo: 'partido/:id' },
      { path: 'guardadas', redirectTo: 'partidos' },
      { path: 'jugadores', loadComponent: () => import('./pages/players.page').then((m) => m.PlayersPage), title: 'Jugadores · alineate' },
      { path: 'tacticas', loadComponent: () => import('./pages/tactics.page').then((m) => m.TacticsPage), title: 'Tácticas · alineate' },
      { path: 'tacticas/:id', loadComponent: () => import('./pages/tactic-edit.page').then((m) => m.TacticEditPage), title: 'Táctica · alineate' },
      { path: 'perfil', loadComponent: () => import('./pages/profile.page').then((m) => m.ProfilePage), title: 'Mi perfil · alineate' },
      { path: 'empezar', loadComponent: () => import('./pages/onboarding.page').then((m) => m.OnboardingPage), title: 'Empezar · alineate' },
    ],
  },
  { path: '**', redirectTo: '' },
];
