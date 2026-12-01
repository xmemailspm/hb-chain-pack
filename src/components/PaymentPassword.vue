<script setup lang="ts">
import { ref, watch } from 'vue'
import { Icon } from 'vant'
import 'vant/es/icon/style'

const emit = defineEmits<{
  close: []
  complete: [password: string]
  change: []
}>()

defineProps<{ loading: boolean; error: string }>()

const password = ref('')
const invalid = ref(false)
const isPasswordVisible = ref(false)

watch(password, (value) => {
  const digits = value.replace(/\D/g, '').slice(0, 6)
  if (digits !== value) password.value = digits
  if (digits.length === 6) invalid.value = false
  emit('change')
})

function submit() {
  if (password.value.length !== 6) {
    invalid.value = true
    return
  }
  emit('complete', password.value)
}
</script>

<template>
  <form class="password-form" role="dialog" aria-modal="true" aria-label="输入支付密码" @submit.prevent="submit">
    <div class="password-field" :class="{ invalid }">
      <input
        id="payment-password"
        v-model="password"
        :type="isPasswordVisible ? 'text' : 'password'"
        inputmode="numeric"
        pattern="[0-9]*"
        maxlength="6"
        autocomplete="off"
        :disabled="loading"
        placeholder="请输入支付密码"
        aria-label="六位支付密码"
      />
      <button
        class="visibility-button"
        type="button"
        :aria-label="isPasswordVisible ? '隐藏密码' : '显示密码'"
        :aria-pressed="isPasswordVisible"
        @pointerdown.prevent
        @click="isPasswordVisible = !isPasswordVisible"
      >
        <Icon :name="isPasswordVisible ? 'eye-o' : 'closed-eye'" aria-hidden="true" />
      </button>
    </div>
    <p v-if="invalid || error" class="password-error" role="alert">{{ invalid ? '请输入6位支付密码' : error }}</p>
    <div class="password-actions">
      <button class="cancel-button" type="button" :disabled="loading" @click="emit('close')">取消</button>
      <button class="confirm-button" type="submit" :disabled="loading">{{ loading ? '解锁中…' : '确认' }}</button>
    </div>
  </form>
</template>

<style scoped>
.password-form {
  position: absolute;
  inset: 0;
  z-index: 3;
  animation: controls-appear 240ms ease both;
}

.password-field {
  position: absolute;
  top: 58.3%;
  left: 8.3%;
  width: 83.4%;
  height: 10%;
  min-height: 44px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: #fff;
  transition: border-color 150ms ease;
}

.password-field.invalid { border-color: #ffcab7; }

.password-field input {
  display: block;
  width: 100%;
  height: 100%;
  padding: 0 54px 0 16px;
  border: 0;
  background: transparent;
  color: #333;
  font-size: 16px;
  outline: 0;
}

.password-field input::placeholder { color: #999; opacity: 1; }

.visibility-button {
  position: absolute;
  top: 50%;
  right: 2px;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  transform: translateY(-50%);
  padding: 0;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: #9b9b9b;
  cursor: pointer;
}

.visibility-button :deep(.van-icon) { font-size: 21px; }

.visibility-button:focus-visible { outline: 2px solid #e9aa89; outline-offset: -4px; }

.password-error {
  position: absolute;
  top: 68.2%;
  left: 8.3%;
  margin: 0;
  color: #ffe3ce;
  font-size: 11px;
}

.password-actions {
  position: absolute;
  top: 71.5%;
  left: 8.3%;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  width: 83.4%;
  height: 9.2%;
  min-height: 40px;
}

.password-actions button {
  min-width: 0;
  padding: 0;
  border: 0;
  border-radius: 12px;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
}

.cancel-button { color: #fff; background: #f47d6e; }
.confirm-button { color: #393939; background: #f5dfbb; }
.password-actions button:active { filter: brightness(0.96); }
.password-actions button:disabled { cursor: default; opacity: 0.75; }

@keyframes controls-appear {
  from { opacity: 0; transform: translateY(7px); }
  to { opacity: 1; transform: translateY(0); }
}

@media (prefers-reduced-motion: reduce) {
  .password-form { animation: none; }
}
</style>
