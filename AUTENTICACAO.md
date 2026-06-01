## 🔐 Sistema de Login com Verificação SMS - Conecta&Saúde

### ✅ Implementação Completa

Este documento descreve o novo sistema de autenticação com verificação por SMS para profissionais de saúde.

---

## 🎯 Fluxos de Autenticação

### 1️⃣ **CLIENTE/PACIENTE** (Sem SMS)

**Página de Login:** `login-cliente.html`

#### Fluxo:
1. Acessa `/login-cliente.html`
2. Faz login com CPF/Cartão SUS + Senha
3. OU Cria nova conta (cadastro)
4. Recebe token JWT automaticamente
5. Redirecionado para `/painel-cliente.html`

#### Dashboard do Cliente:
- **Solicitar Senha de Atendimento**: Escolhe UBS e tipo de atendimento
- **Visualizar Fila**: Acompanha posição e tempo estimado
- **Listar UBS**: Vê todas as unidades disponíveis com capacidade

---

### 2️⃣ **ATENDENTE** (Com SMS)

**Página de Login:** `login-atendente.html`
**Dashboard:** `painel-atendente.html`

#### Fluxo de Autenticação:
1. Acessa `/login-atendente.html`
2. Insere CPF + Senha
3. **Sistema envia SMS com código de 6 dígitos** para telefone cadastrado
4. Usuário digita o código SMS
5. Verifica código
6. Recebe token JWT
7. Redirecionado para `/painel-atendente.html`

#### Dashboard do Atendente - Funcionalidades:
- **🎟️ Próximo a Chamar**: Botão para chamar próximo paciente da fila
- **💉 Vacinas Disponíveis**: Quantidade e tipos em estoque
- **👨‍⚕️ Médicos Online**: Lista de médicos disponíveis
- **👩‍⚕️ Enfermeiros Online**: Lista de enfermeiros disponíveis
- **⏱️ Tempo de Espera**: Estimativa em tempo real
- **📊 Fila Ativa**: Total de pacientes aguardando
- **📋 Próximos na Fila**: Lista dos 5 primeiros pacientes

---

### 3️⃣ **MÉDICO** (Com SMS)

**Página de Login:** `login-profissional.html` (seleção: Médico)
**Dashboard:** `painel-medico.html`

#### Fluxo de Autenticação:
1. Acessa `/login-profissional.html`
2. Seleciona perfil: "👨‍⚕️ Médico"
3. Insere CPF + Senha
4. **Sistema envia SMS com código** para telefone cadastrado
5. Digita código SMS
6. Verifica
7. Recebe token
8. Redirecionado para `/painel-medico.html`

#### Dashboard do Médico - Funcionalidades:
- **👨‍⚕️ Seu Status**: Botão para marcar como Disponível/Indisponível
- **🏥 Sua Especialidade**: Exibe especialidade médica
- **💉 Vacinas Disponíveis**: Lista todas as vacinas com doses disponíveis
- **⚙️ Ações Rápidas**: Histórico e atualização de dados

---

### 4️⃣ **ENFERMEIRO** (Com SMS)

**Página de Login:** `login-profissional.html` (seleção: Enfermeiro)
**Dashboard:** `painel-enfermeiro.html`

#### Fluxo de Autenticação:
1. Acessa `/login-profissional.html`
2. Seleciona perfil: "👩‍⚕️ Enfermeiro"
3. Insere CPF + Senha
4. **Sistema envia SMS com código** para telefone cadastrado
5. Digita código SMS
6. Verifica
7. Recebe token
8. Redirecionado para `/painel-enfermeiro.html`

#### Dashboard do Enfermeiro - Funcionalidades:
- **💉 Vacinas Disponíveis**: Grid com cards de vacinas
- **📊 Resumo de Vacinas**: Total de tipos em estoque
- **📍 Informações Detalhadas**:
  - Nome da vacina
  - Quantidade em estoque
  - Quantidade mínima
  - Lote e data de vencimento
  - Status (OK ou ESTOQUE BAIXO)
  - Botão para registrar aplicação
- **👩‍⚕️ Seu Status**: Marcar como Disponível/Indisponível

---

## 🔒 Sistema de Verificação SMS

### Como Funciona:

#### Backend - Endpoints Novos:

```
POST /api/auth/send-verification-code
├── Requer: user_id, document
├── Ação: Gera código de 6 dígitos
├── Validade: 15 minutos
└── Envia SMS simulado

POST /api/auth/verify-code
├── Requer: user_id, code
├── Ação: Valida o código
├── Limite: 3 tentativas
└── Retorna: JWT Token

POST /api/auth/resend-code
├── Requer: user_id
├── Ação: Reenvia código anterior
└── Aviso: Máximo 3 reenvios
```

#### Tabela de Verificação:

```sql
CREATE TABLE verification_codes (
  id INTEGER PRIMARY KEY,
  user_id INTEGER,
  code TEXT UNIQUE,          -- Código de 6 dígitos
  phone TEXT,                -- Telefone para envio
  attempts INTEGER DEFAULT 0, -- Tentativas (máx 3)
  verified INTEGER DEFAULT 0,  -- 0=pendente, 1=verificado
  expires_at TEXT,           -- Válido por 15 minutos
  created_at TEXT,
  verified_at TEXT
)
```

#### Requisitos para SMS:

- **Telefone Cadastrado**: Profissional deve ter `phone` preenchido no cadastro
- **Formato**: `(XX) XXXXX-XXXX`
- **Simulação**: SMS é exibido no console do servidor
- **Produção**: Integrar com Twilio, AWS SNS, etc.

---

## 📝 Dados de Teste

### Credenciais Padrão:

| Perfil | Document | Password | Phone | SMS |
|--------|----------|----------|-------|-----|
| Paciente | 12345678900 | 123456 | - | ❌ |
| Atendente | 33333333333 | atendente123 | (98) 99999-0001 | ✅ |
| Médico | 11111111111 | medico123 | (98) 99999-0002 | ✅ |
| Enfermeiro | 22222222222 | enfermeiro123 | (98) 99999-0003 | ✅ |

### Exemplo SMS Simulado:

```
📱 SMS Simulado enviado para (98) 99999-0001: Código 453821
```

---

## 🎨 Interface do Usuário

### Páginas de Login:

1. **`login-cliente.html`**
   - Abas: Login / Cadastro
   - Sem SMS (login direto)
   - Redireciona para `/painel-cliente.html`

2. **`login-atendente.html`**
   - 2 passos: Credenciais → SMS
   - Campos: CPF + Senha
   - SMS: Input de 6 dígitos
   - Redireciona para `/painel-atendente.html`

3. **`login-profissional.html`**
   - Seletor de rol: Médico / Enfermeiro
   - 2 passos: Credenciais → SMS
   - SMS: Input de 6 dígitos com cópia/cola
   - Redireciona para `/painel-medico.html` ou `/painel-enfermeiro.html`

### Dashboards:

- **`painel-cliente.html`**: Solicitar senha, acompanhar fila, ver UBS
- **`painel-atendente.html`**: Chamar próximo, vacinas, profissionais, fila
- **`painel-medico.html`**: Status disponibilidade, especialidade, vacinas
- **`painel-enfermeiro.html`**: Vacinas com grid visual, estoque baixo alerts

---

## 🚀 Como Usar

### 1. Iniciar o Servidor:
```bash
cd "c:\Users\Thiago Silva\Desktop\Nova pasta\natureza"
npm start
```

### 2. Acessar Páginas:

**Cliente:**
```
http://127.0.0.1:3000/login-cliente.html
```

**Atendente:**
```
http://127.0.0.1:3000/login-atendente.html
```

**Profissional (Médico/Enfermeiro):**
```
http://127.0.0.1:3000/login-profissional.html
```

### 3. Testar Fluxo SMS:

1. Acesse login de profissional
2. Insira: `11111111111` (Médico) / `medico123`
3. Observe console do servidor → SMS com código
4. Copie código e cola nos 6 campos
5. Clique Verificar
6. Redirecionado para dashboard

---

## 🔌 Integração com SMS Real

### Para produção (exemplo com Twilio):

```javascript
import twilio from 'twilio';

const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);

export async function sendSMS(phoneNumber, code) {
  const message = await client.messages.create({
    body: `Seu código de verificação Conecta&Saúde: ${code}`,
    from: process.env.TWILIO_PHONE,
    to: phoneNumber
  });
  return message.sid;
}
```

### Variáveis de ambiente necessárias:

```env
TWILIO_ACCOUNT_SID=xxx
TWILIO_AUTH_TOKEN=xxx
TWILIO_PHONE=+5598999999999
```

---

## 🐛 Troubleshooting

### Código SMS não chega?
- ✅ Verifique console do servidor para SMS simulado
- ✅ Confirme que `phone` está cadastrado no usuário
- ✅ Em produção: integre Twilio/AWS SNS

### Código expirado?
- ✅ Reenvie clicando em "Reenviar código"
- ✅ Limite: 3 reenvios
- ✅ Validade: 15 minutos

### Muitas tentativas incorretas?
- ✅ Após 3 tentativas erradas, código é invalidado
- ✅ Clique "Reenviar código" para novo código

---

## 📊 Status da Implementação

✅ **Tabela de Verificação SMS** - Criada  
✅ **Endpoints de SMS** - Implementados  
✅ **Login Atendente** - Funcional com SMS  
✅ **Login Profissional** - Funcional com SMS (Médico/Enfermeiro)  
✅ **Login Cliente** - Funcional (sem SMS)  
✅ **Dashboard Atendente** - Completo  
✅ **Dashboard Médico** - Completo  
✅ **Dashboard Enfermeiro** - Completo  
✅ **Dashboard Cliente** - Completo  

---

## 🔐 Segurança Implementada

✅ JWT com expiração (8 horas)
✅ Limite de tentativas SMS (3 tentativas)
✅ Código expira em 15 minutos
✅ Senhas com hash PBKDF2
✅ Validação de entrada
✅ Log de auditoria
✅ CORS habilitado
✅ Tokens não armazenam senhas

---

*Implementação concluída em: 01 de junho de 2026*
