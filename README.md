# PURGATÓRIO UNDER — Portal Oficial

Portal oficial da **PURGATÓRIO UNDER** (`https://www.purgatoriounder.under`), coletivo mineiro de Hard Techno, Industrial Techno e Hardgroove.

## Recursos Implementados
- **Acesso Público Total**: Navegação livre sem cadastro (Início, Explorar, Artistas, Perfil Individual, Playlists, Eventos, Sobre e Contato).
- **Pastas Iniciais Vazias**: O banco PostgreSQL inicia 100% limpo, exibindo links diretos de criação/envio para o administrador criar e publicar cada artista, faixa, playlist e evento.
- **PURGATÓRIO ADMIN Exclusivo por E-mail OTP**: Acesso via aba discreta **ADM**, restrito exclusivamente a `purgatoriounder@gmail.com` com código de 6 dígitos enviado por e-mail (hash SHA-256 + expiração de 10 min + cookie JWT HTTP-only).
- **Uploads do Celular + Streaming Direto do Google Drive**: Imagens e áudios podem ser enviados direto do celular; áudios hospedados no Google Drive são transmitidos pelo proxy `/api/stream/drive/:fileId` (com HTTP 206 Range para avançar/voltar) direto no player persistente do site — **sem nunca abrir o Google Drive**.
- **Edição na Fonte do Design + Teclado Integrado**: Nomes de artistas, faixas e títulos editáveis diretamente na fonte industrial metálica do design, com botão de teclado integrado (foco nativo mobile + teclado virtual PT-BR embutido).
- **Infraestrutura VPS Própria**: Docker Compose (Node.js + PostgreSQL 16 + Nginx + SSL Certbot + UFW + Fail2Ban + Backup diário automático) e script `termux-deploy.sh` pronto para subir no repositório `https://github.com/gabrielpimentel448-dot/purgatoriounder.under`.
