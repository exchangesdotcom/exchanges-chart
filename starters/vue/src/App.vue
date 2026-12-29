<script setup>
import { ref } from "vue";
import { Chart } from "exchanges-chart/vue";
import "exchanges-chart/3d";   // the chart opens in 3D; with view3d: false in its options it needs no 3D file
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
