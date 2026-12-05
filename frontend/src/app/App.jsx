import { QueryClientProvider } from '@tanstack/react-query';
import AppRouter from './AppRouter';
import { queryClient } from '../shared/api/queryClient';
import { ColorVisionProvider } from '../shared/accessibility/ColorVisionContext';
import './App.css';

export default function App() {
  return (
    <ColorVisionProvider>
      <QueryClientProvider client={queryClient}>
        <AppRouter />
      </QueryClientProvider>
    </ColorVisionProvider>
  );
}
