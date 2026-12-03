<script setup lang="ts">
import { ref, watch } from 'vue'
import { Icon } from 'vant'
import 'vant/es/icon/style'

const emit = defineEmits<{
  close: []
  complete: [password: string, googleCode?: string]
  invalid: [message: string]
}>()

const props = defineProps<{ loading: boolean; googleEnabled: boolean }>()

const password = ref('')
const googleCode = ref('')
const input = ref<HTMLInputElement | null>(null)
const isPasswordVisible = ref(false)

defineExpose({ focusInput: () => input.value?.focus() })

watch(password, (value) => {
  const digits = value.replace(/\D/g, '').slice(0, 6)
  if (digits !== value) password.value = digits
})
watch(googleCode, (value) => {
  const digits = value.replace(/\D/g, '').slice(0, 6)
  if (digits !== value) googleCode.value = digits
})

function submit() {
  if (props.loading) return
  if (password.value.length !== 6) {
    emit('invalid', '请输入6位支付密码')
    return
  }
  if (props.googleEnabled && googleCode.value.length !== 6) {
    emit('invalid', '请输入6位谷歌验证码')
    return
  }
  input.value?.blur()
  emit('complete', password.value, props.googleEnabled ? googleCode.value : undefined)
}

</script>

<template>
  <form class="password-form" role="dialog" aria-modal="true" aria-label="输入支付密码" novalidate @submit.prevent="submit">
    <div class="password-controls" :class="{ 'has-google': googleEnabled }">
      <div class="password-field">
        <input
          id="payment-password"
          ref="input"
          v-model="password"
          :type="isPasswordVisible ? 'text' : 'password'"
          inputmode="numeric"
          enterkeyhint="done"
          pattern="[0-9]*"
          maxlength="6"
          autocomplete="off"
          :disabled="loading"
          placeholder="请输入支付密码"
          aria-label="六位支付密码"
          @keydown.enter.prevent="submit"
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
      <div v-if="googleEnabled" class="password-field google-field">
        <input
          v-model="googleCode"
          type="text"
          inputmode="numeric"
          enterkeyhint="done"
          pattern="[0-9]*"
          maxlength="6"
          autocomplete="one-time-code"
          :disabled="loading"
          placeholder="请输入谷歌验证码"
          aria-label="六位谷歌验证码"
          @keydown.enter.prevent="submit"
        />
      </div>
      <div class="password-actions">
        <button class="cancel-button" type="button" :disabled="loading" @click="emit('close')">取消</button>
        <button class="confirm-button" type="submit" :disabled="loading">确认</button>
      </div>
    </div>
  </form>
</template>

<style scoped>
.password-form {
  position: absolute;
  inset: 0;
  z-index: 3;
}

.password-controls {
  position: absolute;
  top: 58.3%;
  left: 8.3%;
  width: 83.4%;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.password-controls.has-google { top: 48%; gap: 10px; }
.has-google .password-field { height: 44px; }
.google-field input { padding-right: 16px; }

.password-field {
  position: relative;
  width: 100%;
  height: 48px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: #fff;
  transition: border-color 150ms ease;
}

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

.password-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  width: 100%;
  height: 44px;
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

</style>
