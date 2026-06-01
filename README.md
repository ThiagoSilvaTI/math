# Conecta&Saúde — Santa Inês MA

Sistema de gestão de UBS com fila digital, mapa das unidades e login com verificação por SMS (simulado no console do servidor).

## Como rodar

```powershell
cd natureza
npm install
npm rebuild better-sqlite3
npm run db:init
npm start
```

Acesse: **http://127.0.0.1:3000/inicio.html**

Se a porta 3000 estiver ocupada, encerre o processo anterior e rode `npm start` de novo para carregar as alterações da API.

## Perfis e páginas

| Perfil | Login | Painel |
|--------|-------|--------|
| Cliente | `inicio.html` ou `login-cliente.html` | `painel-cliente.html` — solicitar senha |
| Atendente | `login-atendente.html` | `painel-atendente.html` — chamar senha, vacinas, equipe, espera |
| Médico | `login-profissional.html` | `painel-medico.html` — disponibilidade |
| Enfermeiro | `login-profissional.html` | `painel-enfermeiro.html` — vacinas disponíveis |
| Administrador | `login-admin.html` (tel. **5598984673820**) | `painel-admin.html` — cadastrar funcionários |

## Verificação SMS

- Número da empresa (remetente simulado): **5598984673820**
- Médico, enfermeiro e atendente: após CPF e senha, um código de 6 dígitos é enviado ao **telefone cadastrado** (mensagem aparece no terminal onde o servidor está rodando).
- Administrador: mesmo fluxo no login admin.

## Admin — cadastro de funcionários

No painel admin informe: nome, CPF, e-mail, telefone, data de nascimento (mínimo **18 anos**) e cargo.

A senha inicial é enviada por SMS ao telefone do funcionário. No login, ele usa CPF + senha + código SMS.

## Mapa de UBS

**http://127.0.0.1:3000/mapa.html** — 8 UBS de Santa Inês MA com marcadores no OpenStreetMap.

## Contas de teste (após `npm run db:init`)

| Perfil | Documento / Telefone | Senha |
|--------|----------------------|-------|
| Admin | 5598984673820 | admin123 |
| Médico | 11111111111 | medico123 |
| Enfermeiro | 22222222222 | enfermeiro123 |
| Atendente | 33333333333 | atendente123 |
| Cliente | 12345678900 | 123456 |

## Variáveis de ambiente (`.env`)

| Variável | Padrão |
|----------|--------|
| `PORT` | 3000 |
| `SAUDE_SECRET` | altere em produção |
| `SAUDE_COMPANY_PHONE` | 5598984673820 |
| `SAUDE_DB_PATH` | ./database/saude.db |
