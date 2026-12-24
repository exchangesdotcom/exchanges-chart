<script setup>
import { ref } from "vue";
import { Chart } from "exchanges-chart/vue";
import { bars } from "./bars.js";

const theme = ref("light");
const options = { name: "Simulated market", indicators: ["sma", "rsi"] };
</script>

<template>
  <main>
    <h1>A price chart in Vue</h1>
    <p><button @click="theme = theme === 'light' ? 'dark' : 'light'">Light or dark</button></p>
    <Chart :data="bars" :theme="theme" :options="options" :height="520" />
  </main>
</template>
