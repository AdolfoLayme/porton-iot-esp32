// Función de Vercel (Node.js). La lógica vive en servidor/; aquí solo se conecta.
import { atender } from '../servidor/app.js';

export default { fetch: atender };
