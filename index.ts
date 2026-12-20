import { registerRootComponent } from 'expo';

// Arka plan konum görevinin uygulama başlarken tanımlanması için ilk sırada import edilmeli.
import './src/tracking';
import App from './App';

registerRootComponent(App);
